/**
 * Le climat à venir en un point : projections CMIP6 de la Banque mondiale (Climate Change Knowledge Portal), sur une
 * maille de 0,25° (25 km environ), en écart avec 1995-2014.
 *
 * Chaque indicateur est un fichier NetCDF mondial de plusieurs Mo, non compressé, sur un stockage public. On n'en lit
 * que l'en-tête (où commencent les données) puis les quatre octets du point : rien à héberger, rien à recalculer.
 */
import type { Point } from "@/lib/placePoint";

const BASE = "https://wbg-cckp.s3.amazonaws.com/data/cmip6-x0.25";
const HEADER_BYTES = 24_000;
const ROWS = 721, COLUMNS = 1440;

/** tas : température (°C) ; hd30 : jours au-dessus de 30 °C ; prpercnt : pluie (%) ; cdd : jours sans pluie d'affilée. */
export const INDICATORS = ["tas", "hd30", "prpercnt", "cdd"] as const;
export type Indicator = (typeof INDICATORS)[number];
/** Trajectoire intermédiaire (SSP2-4.5), puis fortes émissions (SSP3-7.0). */
export const HORIZONS = [
  { key: "mid", scenario: "ssp245", years: "2040-2059" },
  { key: "late", scenario: "ssp245", years: "2080-2099" },
  { key: "lateHigh", scenario: "ssp370", years: "2080-2099" },
] as const;
export type HorizonKey = (typeof HORIZONS)[number]["key"];

/** Critère du GIEC (AR6, Atlas) : accord entre modèles, changement faible, ou signaux contraires. */
export type Agreement = "robust" | "small" | "conflicting";
export interface Projection { value: number; agreement: Agreement; low: number | null; high: number | null }
export type ClimateFuture = Record<HorizonKey, Record<Indicator, Projection | null>>;

/** Position des données de chaque variable dans un fichier NetCDF classique (format CDF-1 ou CDF-2). */
export function netcdfOffsets(buffer: ArrayBuffer): Map<string, number> {
  const view = new DataView(buffer), ascii = new TextDecoder();
  let at = 0;
  const int = () => { const v = view.getInt32(at); at += 4; return v; };
  const padded = (n: number) => { at += Math.ceil(n / 4) * 4; };
  const name = () => { const n = int(), s = ascii.decode(new Uint8Array(buffer, at, n)); padded(n); return s; };
  const SIZE: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 4, 6: 8 };
  const attributes = () => {
    int();
    for (let n = int(); n > 0; n--) { name(); const size = SIZE[int()]; if (!size) throw new Error("netcdf: type"); padded(int() * size); }
  };
  const version = view.getUint8(3);
  if (ascii.decode(new Uint8Array(buffer, 0, 3)) !== "CDF" || (version !== 1 && version !== 2)) throw new Error("netcdf: format");
  at = 8; // signature, nombre d'enregistrements
  int();
  for (let n = int(); n > 0; n--) { name(); int(); }
  attributes();
  int();
  const offsets = new Map<string, number>();
  for (let n = int(); n > 0; n--) {
    const variable = name();
    const dimensions = int(); // à part : « at += 4 * int() » lirait « at » avant que int() l'avance
    at += 4 * dimensions;
    attributes();
    int(); int();
    offsets.set(variable, version === 1 ? view.getUint32(at) : Number(view.getBigUint64(at)));
    at += version === 1 ? 4 : 8;
  }
  return offsets;
}

/** Rang de la maille la plus proche : lignes du sud au nord, colonnes depuis -180°. */
export function cellIndex(p: Point): number {
  const row = Math.min(Math.max(Math.round((p.lat + 90) * 4), 0), ROWS - 1);
  const column = ((Math.round((p.lon + 180) * 4) % COLUMNS) + COLUMNS) % COLUMNS;
  return row * COLUMNS + column;
}

async function bytes(url: string, from: number, length: number, signal?: AbortSignal): Promise<ArrayBuffer> {
  const limit = AbortSignal.timeout(25_000);
  const res = await fetch(url, { headers: { Range: `bytes=${from}-${from + length - 1}` }, signal: signal ? AbortSignal.any([signal, limit]) : limit });
  // 200 : l'extrait demandé a été ignoré, et le fichier entier pèse plusieurs Mo.
  if (res.status !== 206) { void res.body?.cancel(); throw new Error(`cckp: ${res.status}`); }
  return res.arrayBuffer();
}

/** L'en-tête ne dépend pas du point : il n'est lu qu'une fois par fichier. */
const headers = new Map<string, Promise<Map<string, number>>>();
function offsetsOf(url: string): Promise<Map<string, number>> {
  let known = headers.get(url);
  if (!known) {
    known = bytes(url, 0, HEADER_BYTES).then(netcdfOffsets);
    known.catch(() => headers.delete(url));
    headers.set(url, known);
  }
  return known;
}

async function readCell(url: string, variable: string, cell: number, signal?: AbortSignal): Promise<number | null> {
  const offset = (await offsetsOf(url)).get(variable);
  if (offset === undefined) throw new Error(`cckp: ${variable}`);
  const v = new DataView(await bytes(url, offset + cell * 4, 4, signal)).getFloat32(0);
  return Math.abs(v) < 1e19 ? v : null;
}

export async function fetchClimateFuture(p: Point, signal?: AbortSignal): Promise<ClimateFuture | null> {
  const cell = cellIndex(p);
  const one = async (indicator: Indicator, { scenario, years }: (typeof HORIZONS)[number]): Promise<Projection | null> => {
    const url = (percentile: string) =>
      `${BASE}/${indicator}/ensemble-all-${scenario}/anomaly-${indicator}-annual-mean_cmip6-x0.25_ensemble-all-${scenario}_climatology_${percentile}_${years}.nc`;
    const variable = `anomaly-${indicator}-annual-mean`;
    // La fourchette n'est lue que pour la température, pour limiter le nombre de demandes.
    const ranged = indicator === "tas";
    const [value, signalCode, low, high] = await Promise.all([
      readCell(url("median"), variable, cell, signal),
      readCell(url("median"), `anomalysignificance-${indicator}-annual-mean`, cell, signal),
      ranged ? readCell(url("p10"), variable, cell, signal) : null,
      ranged ? readCell(url("p90"), variable, cell, signal) : null,
    ]);
    if (value === null || signalCode === 0) return null;
    return { value, agreement: signalCode === null ? "robust" : signalCode === 1 ? "small" : "conflicting", low, high };
  };
  const result = Object.fromEntries(await Promise.all(HORIZONS.map(async (h) =>
    [h.key, Object.fromEntries(await Promise.all(INDICATORS.map(async (i) => [i, await one(i, h)])))]))) as ClimateFuture;
  return HORIZONS.some((h) => INDICATORS.some((i) => result[h.key][i])) ? result : null;
}
