/**
 * Un point choisi sur la carte (`/carte`) : adresse de la page, vues disponibles selon le pays et lecture des
 * réponses des sources ouvertes. Aucune requête ici (elles sont dans `placeSources.ts`).
 *
 * Les vues retenues ont toutes une licence qui permet l'usage d'une coopérative : Licence Ouverte (IGN), Service
 * public de Wallonie, CC BY (Sentinel-2 sans nuages 2016 et 2017, EOX), domaine public (NASA). Ne pas ajouter les
 * mosaïques EOX de 2018 et après (usage non commercial) ni les tuiles d'Esri (conditions d'usage payantes).
 */
import { uiLanguage } from "@/lib/language";

export interface Point { lat: number; lon: number }

const round = (n: number) => Math.round(n * 1e5) / 1e5;

/** Ramène une longitude lue sur une carte qui se répète (361° → 1°) et arrondit au mètre. */
export function normalizePoint(lat: number, lon: number): Point | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90) return null;
  return { lat: round(lat), lon: round(((((lon + 180) % 360) + 360) % 360) - 180) };
}

export function pointFromParams(params: URLSearchParams): Point | null {
  const lat = params.get("lat"), lon = params.get("lon");
  return lat?.trim() && lon?.trim() ? normalizePoint(Number(lat), Number(lon)) : null;
}

export function distanceKm(a: Point, b: Point): number {
  const r = (x: number) => (x * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lon - a.lon) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/* ── Vues ── */

export interface PlaceView {
  id: string;
  /** Années affichées telles quelles ; les vues sans années ont un libellé traduit (`place.view.<id>`). */
  years?: string;
  url: string;
  /** Service d'images par emprise (Wallonie) plutôt que par tuiles. */
  bbox?: boolean;
  maxNativeZoom: number;
  attribution: string;
  kind: "photo" | "map" | "satellite";
}

const IGN = '© <a href="https://cartes.gouv.fr">IGN</a>';
const SPW = '© <a href="https://geoportail.wallonie.be">Service public de Wallonie</a>';
const ign = (id: string, layer: string, format: "png" | "jpeg", maxNativeZoom: number, extra: Partial<PlaceView> = {}): PlaceView => ({
  id, maxNativeZoom, kind: "photo", attribution: IGN, ...extra,
  url: `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${layer}&STYLE=normal&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=image/${format}`,
});
const spw = (id: string, service: string, extra: Partial<PlaceView> = {}): PlaceView => ({
  id, maxNativeZoom: 19, kind: "photo", attribution: SPW, bbox: true, ...extra,
  url: `https://geoservices.wallonie.be/arcgis/rest/services/${service}/MapServer/export`,
});

const FRANCE: PlaceView[] = [
  ign("cassini", "BNF-IGNF_GEOGRAPHICALGRIDSYSTEMS.CASSINI", "png", 14, { kind: "map", attribution: `${IGN}, BnF` }),
  ign("etatMajor", "GEOGRAPHICALGRIDSYSTEMS.ETATMAJOR40", "jpeg", 15, { kind: "map" }),
  ign("fr1950", "ORTHOIMAGERY.ORTHOPHOTOS.1950-1965", "png", 18, { years: "1950-1965" }),
  ign("fr1965", "ORTHOIMAGERY.ORTHOPHOTOS.1965-1980", "png", 18, { years: "1965-1980" }),
  ign("fr1980", "ORTHOIMAGERY.ORTHOPHOTOS.1980-1995", "png", 18, { years: "1980-1995" }),
  ign("fr2000", "ORTHOIMAGERY.ORTHOPHOTOS2000-2005", "jpeg", 18, { years: "2000-2005" }),
  ign("fr2006", "ORTHOIMAGERY.ORTHOPHOTOS2006-2010", "jpeg", 18, { years: "2006-2010" }),
  ign("fr2011", "ORTHOIMAGERY.ORTHOPHOTOS2011-2015", "jpeg", 18, { years: "2011-2015" }),
  ign("latest", "ORTHOIMAGERY.ORTHOPHOTOS", "jpeg", 19),
];
const WALLONIA: PlaceView[] = [
  spw("ferraris", "CARTES_ANCIENNES/FERRARIS", { kind: "map" }),
  spw("vandermaelen", "CARTES_ANCIENNES/VDML", { kind: "map" }),
  spw("wal1971", "IMAGERIE/ORTHO_1971", { years: "1971" }),
  spw("wal1978", "IMAGERIE/ORTHO_1978_1990", { years: "1978-1990" }),
  spw("wal1994", "IMAGERIE/ORTHO_1994_2000", { years: "1994-2000" }),
  spw("wal2006", "IMAGERIE/ORTHO_2006_2007", { years: "2006-2007" }),
  spw("wal2015", "IMAGERIE/ORTHO_2015", { years: "2015" }),
  spw("latest", "IMAGERIE/ORTHO_LAST"),
];
const sentinel = (year: 2016 | 2017, layer: string): PlaceView => ({
  id: `sentinel${year}`, kind: "satellite", maxNativeZoom: 14,
  url: `https://tiles.maps.eox.at/wmts/1.0.0/${layer}/default/g/{z}/{y}/{x}.jpg`,
  attribution: `<a href="https://cloudless.eox.at">EOxCloudless</a> by EOX IT Services GmbH (Contains modified Copernicus Sentinel data ${year === 2016 ? "2016 &amp; 2017" : "2017"}), CC BY 4.0`,
});

/** Image quotidienne de la NASA : on prend celle d'il y a deux jours, la dernière à couvrir toute la planète. */
export function dailyView(now: Date): PlaceView {
  const day = new Date(now.getTime() - 2 * 86_400_000).toISOString().slice(0, 10);
  return {
    id: "daily", years: day, kind: "satellite", maxNativeZoom: 9, attribution: '<a href="https://earthdata.nasa.gov/gibs">NASA GIBS</a>',
    url: `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_NOAA20_CorrectedReflectance_TrueColor/default/${day}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg`,
  };
}

/** Vues proposées à cet endroit, de la plus ancienne à la plus récente, puis les vues satellites mondiales. */
export function viewsFor(place: Pick<PlaceInfo, "country" | "codes"> | null | undefined, now = new Date()): PlaceView[] {
  const local = place?.country === "FR" ? FRANCE : place?.codes.includes("BE-WAL") ? WALLONIA : [];
  return [...local, sentinel(2016, "s2cloudless_3857"), sentinel(2017, "s2cloudless-2017_3857"), dailyView(now)];
}

/** La vue ouverte d'abord : la photo aérienne la plus récente, sinon le satellite. */
export function defaultView(views: PlaceView[]): PlaceView {
  return views.find((v) => v.id === "latest") ?? views.find((v) => v.id === "sentinel2017") ?? views[0];
}

/** Adresse de l'image d'une tuile pour un service par emprise (Web Mercator). */
export function bboxTileUrl(base: string, x: number, y: number, z: number): string {
  const half = 20037508.342789244, size = (2 * half) / 2 ** z;
  const bbox = [-half + x * size, half - (y + 1) * size, -half + (x + 1) * size, half - y * size].join(",");
  return `${base}?${new URLSearchParams({ bbox, bboxSR: "3857", imageSR: "3857", size: "256,256", format: "png", transparent: "true", f: "image" })}`;
}

/* ── Le lieu (Nominatim) ── */

export interface PlaceInfo {
  name: string;
  label: string;
  /** Code ISO du pays, en majuscules. */
  country: string | null;
  /** Codes officiels, du plus proche au plus large (FR:89024, FR-89, FR-BFC, FR). */
  codes: string[];
  /** Article cité par OpenStreetMap, « fr:Auxerre ». */
  wikipedia: string | null;
  population: { count: number; year: string | null } | null;
}

/* ── Histoire ── */

/** La section « Histoire » d'un article reçu en texte (titres « == … == »), sans ses sous-titres. */
export function historySection(text: string, max = 1600): string {
  const start = /^==\s*(?:Histoire|History|Historique)\s*==\s*$/im.exec(text);
  if (!start) return "";
  const rest = text.slice(start.index + start[0].length);
  const end = /^==[^=].*==\s*$/m.exec(rest);
  return shorten((end ? rest.slice(0, end.index) : rest).replace(/^=+.*=+\s*$/gm, ""), max);
}

/** Le texte avant le premier titre. */
export function introduction(text: string, max = 700): string {
  const end = /^==.*==\s*$/m.exec(text);
  return shorten(end ? text.slice(0, end.index) : text, max);
}

/** Coupe à la fin d'une phrase, à défaut à un mot. */
export function shorten(text: string, max: number): string {
  const flat = text.replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  const sentence = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf(".\n"));
  if (sentence > max * 0.5) return cut.slice(0, sentence + 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 1)).replace(/[\s,;:–—-]+$/, "")}…`;
}

export interface DatedPlace { id: string; label: string; year: number; precision: number }

/** Lit les réponses Wikidata : une ligne par lieu (sa date la plus ancienne), sans ceux qui n'ont pas de nom. */
export function datedPlaces(bindings: Record<string, { value: string } | undefined>[], max = 14): DatedPlace[] {
  const byId = new Map<string, DatedPlace>();
  for (const b of bindings) {
    const id = b.i?.value.split("/").pop() ?? "";
    const label = b.iLabel?.value ?? "";
    const year = Number(/^([+-]?\d+)-/.exec(b.d?.value ?? "")?.[1]);
    const precision = Number(b.p?.value);
    if (!id || !label || /^Q\d+$/.test(label) || !Number.isFinite(year) || !(precision >= 7)) continue;
    const known = byId.get(id);
    if (!known || year < known.year) byId.set(id, { id, label, year, precision });
  }
  return [...byId.values()].slice(0, max).sort((a, b) => a.year - b.year);
}

const ROMAN: [number, string][] = [[10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
function roman(n: number): string {
  let out = "";
  for (const [value, sign] of ROMAN) while (n >= value) { out += sign; n -= value; }
  return out;
}

/** Une date connue au siècle près ne s'affiche pas comme une année exacte. */
export function dateLabel(d: Pick<DatedPlace, "year" | "precision">, lng: string): string {
  const fr = uiLanguage(lng) === "fr";
  const before = d.year < 0 ? (fr ? " av. J.-C." : " BC") : "";
  const year = Math.abs(d.year);
  if (d.precision >= 9) return `${year}${before}`;
  if (d.precision === 8) return fr ? `vers ${year}${before}` : `c. ${year}${before}`;
  const century = Math.ceil(year / 100);
  if (fr) return `${roman(century)}${century === 1 ? "er" : "e"} s.${before}`;
  const suffix = century % 10 === 1 && century !== 11 ? "st" : century % 10 === 2 && century !== 12 ? "nd" : century % 10 === 3 && century !== 13 ? "rd" : "th";
  return `${century}${suffix} c.${before}`;
}

/* ── Climat (NASA POWER) ── */

export interface Climate { temperature: number; rain: number; warming: number | null; from: number; to: number; rainfallPeriod: number }

/** Moyenne des dix dernières années complètes, et écart avec 1981-2000. Le mois « 13 » est la moyenne annuelle. */
export function climateSummary(temperature: Record<string, number>, rain: Record<string, number>): Climate | null {
  const annual = (series: Record<string, number>) =>
    Object.entries(series).filter(([k, v]) => k.endsWith("13") && Number.isFinite(v) && v > -900).map(([k, v]) => ({ year: Number(k.slice(0, 4)), v })).sort((a, b) => a.year - b.year);
  const mean = (rows: { v: number }[]) => rows.reduce((s, r) => s + r.v, 0) / rows.length;
  const t = annual(temperature), last = t.slice(-10), r = annual(rain).slice(-10);
  if (last.length < 10 || !r.length) return null;
  const old = t.filter((x) => x.year >= 1981 && x.year <= 2000);
  return {
    temperature: mean(last), rain: mean(r) * 365.25, warming: old.length >= 15 ? mean(last) - mean(old) : null,
    from: last[0].year, to: last[last.length - 1].year, rainfallPeriod: r.length,
  };
}

/* ── Sol et relief ── */

/** Périodes géologiques (clés `place.period.*`), avec leur début en millions d'années. */
const PERIODS: [string, number][] = [
  ["quaternary", 2.58], ["neogene", 23.03], ["paleogene", 66], ["cretaceous", 145], ["jurassic", 201.4], ["triassic", 251.9],
  ["permian", 298.9], ["carboniferous", 358.9], ["devonian", 419.2], ["silurian", 443.8], ["ordovician", 485.4], ["cambrian", 538.8],
];
/** La période des roches, d'après le milieu de leur intervalle d'âge. */
export function geologicPeriod(oldest: number, youngest: number): string {
  const age = (oldest + youngest) / 2;
  return PERIODS.find(([, start]) => age <= start)?.[0] ?? "precambrian";
}

/** Tuile et pixel d'un point, pour lire l'altitude dans une tuile de relief. */
export function tilePixel(p: Point, z: number) {
  const n = 2 ** z, rad = (p.lat * Math.PI) / 180;
  const fx = ((p.lon + 180) / 360) * n;
  const fy = Math.min(Math.max(((1 - Math.asinh(Math.tan(rad)) / Math.PI) / 2) * n, 0), n - 1e-6);
  const x = Math.floor(fx) % n, y = Math.floor(fy);
  return { x, y, px: Math.floor((fx - Math.floor(fx)) * 256), py: Math.floor((fy - y) * 256) };
}
export const terrariumAltitude = (r: number, g: number, b: number) => r * 256 + g + b / 256 - 32768;

/* ── Urbanisme et risques (France) ── */

/** Servitudes dont le nom parle à tous (clés `place.easement.*`) ; les autres sont regroupées sous leur code. */
const EASEMENTS = ["pm1", "pm2", "pm3", "ac1", "ac2", "ac4", "as1", "i3", "i4", "t1"];
/** Plans de prévention des risques, affichés avec les risques plutôt qu'avec l'urbanisme. */
export const RISK_PLANS = ["pm1", "pm2", "pm3"];

export interface Easement { type: string; known: boolean; names: string[] }
export interface Planning {
  zone: { code: string; name: string; type: string } | null;
  document: { type: string | null; url: string } | null;
  approved: string | null;
  /** Commune sans document : le règlement national s'applique. */
  nationalRules: boolean;
  easements: Easement[];
}

/** Lit les couches du Géoportail de l'urbanisme reçues mélangées (l'identifiant commence par le nom de la couche). */
export function planningFrom(features: { id?: unknown; properties: Record<string, any> }[]): Planning {
  const of = (layer: string) => features.filter((f) => String(f.id).startsWith(`${layer}.`)).map((f) => f.properties);
  const zone = of("zone_urba")[0], doc = of("document")[0];
  const id = zone?.gpu_doc_id ?? doc?.gpu_doc_id;
  const date = /^(\d{4})(\d{2})(\d{2})$/.exec(zone?.datvalid ?? "");
  const groups = new Map<string, Set<string>>();
  for (const e of of("assiette_sup_s")) {
    const type = String(e.suptype ?? "").toLowerCase();
    if (!type) continue;
    if (!groups.has(type)) groups.set(type, new Set());
    if (e.nomsuplitt?.trim()) groups.get(type)!.add(e.nomsuplitt.trim());
  }
  const rank = (type: string) => (EASEMENTS.includes(type) ? EASEMENTS.indexOf(type) : EASEMENTS.length);
  return {
    zone: zone?.libelle ? { code: zone.libelle, name: (zone.libelong ?? "").replace(new RegExp(`^${escapeRegExp(zone.libelle)}\\s*[:-]\\s*`), "").trim(), type: zoneType(zone.typezone) } : null,
    document: id ? { type: doc?.du_type ?? null, url: `https://www.geoportail-urbanisme.gouv.fr/map/?documentId=${encodeURIComponent(id)}` } : null,
    approved: date ? `${date[1]}-${date[2]}-${date[3]}` : null,
    nationalRules: of("municipality")[0]?.is_rnu === true,
    easements: [...groups].map(([type, names]) => ({ type, known: EASEMENTS.includes(type), names: [...names].sort((a, b) => a.localeCompare(b, "fr")) })).sort((a, b) => rank(a.type) - rank(b.type) || a.type.localeCompare(b.type)),
  };
}
const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function zoneType(raw: unknown): string {
  const z = String(raw ?? "");
  return /^AU/.test(z) ? "AU" : /^U/.test(z) ? "U" : /^A/.test(z) ? "A" : /^N/.test(z) ? "N" : "";
}

export interface Risk { key: string; label: string; level: string; here: boolean }

/** Risques présents d'après Géorisques : d'abord ceux qui touchent l'adresse, puis ceux connus seulement dans la commune. */
export function risksFrom(report: any): Risk[] {
  if (!report?.risquesNaturels && !report?.risquesTechnologiques) throw new Error("georisques: réponse inattendue");
  return Object.entries({ ...report.risquesNaturels, ...report.risquesTechnologiques } as Record<string, any>)
    .filter(([, r]) => r?.present === true)
    .map(([key, r]) => {
      const address = String(r.libelleStatutAdresse ?? "").trim();
      const here = !!address && !/inconnu|non concern|pas de risque|inexistant/i.test(address);
      return { key, label: r.libelle ?? key, level: here ? address : String(r.libelleStatutCommune ?? "").trim(), here };
    })
    .sort((a, b) => Number(b.here) - Number(a.here) || a.label.localeCompare(b.label, "fr"));
}

/* ── Licences des images ── */

/** Une photo ne se montre que si sa licence permet l'usage par une coopérative (ni « NC » ni droits réservés). */
export function freeLicence(code: string | null | undefined): boolean {
  const c = (code ?? "").toLowerCase().replace(/[\s_]+/g, "-");
  return !!c && !/nc|nd/.test(c) && /^(cc0|cc-by|public-domain|pd)/.test(c);
}
/** « <a>Nom</a> » → « Nom » (les crédits de Commons arrivent en HTML). */
export function plainText(html: string | null | undefined): string {
  return new DOMParser().parseFromString(html ?? "", "text/html").body.textContent?.replace(/\s+/g, " ").trim() ?? "";
}
