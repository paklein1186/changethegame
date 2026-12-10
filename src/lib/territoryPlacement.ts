/**
 * Où ranger un territoire créé depuis une recherche OpenStreetMap (Nominatim).
 *
 * Chaque territoire administratif porte un code officiel unique (`territories.official_code`) :
 * - pays : ISO 3166-1 (FR, BE) ;
 * - région, province, département : ISO 3166-2 (FR-BFC, FR-89, BE-WAL, BE-WNA) ;
 * - commune : code national préfixé du pays (FR:89206 pour l'INSEE, BE:92094 pour l'INS).
 * Le code sert à retrouver un territoire existant avant d'en créer un second, et à trouver son parent :
 * une commune va sous son département s'il existe, sinon sa région, sinon son pays.
 */

export type PlacedLevel = "NATIONAL" | "REGION" | "PROVINCE" | "TOWN";

export interface OsmPlace {
  addresstype?: string;
  type?: string;
  name?: string;
  display_name?: string;
  lat?: string;
  lon?: string;
  place_rank?: number | string;
  address?: Record<string, string>;
  namedetails?: Record<string, string>;
  extratags?: Record<string, string>;
}

export interface Placement {
  level: PlacedLevel;
  /** Nom de référence, dans la langue du lieu. */
  name: string;
  /** Traductions connues d'OpenStreetMap. */
  names: { fr?: string; en?: string };
  officialCode: string | null;
  /** Codes des parents possibles, du plus proche au plus large. */
  parentCodes: string[];
}

const SUBDIVISION = /^[A-Z]{2}-[A-Z0-9]{1,3}$/;
const COUNTRY = /^[A-Z]{2}$/;
const LOCAL = /^[A-Z]{2}:[A-Z0-9]{1,10}$/;

export function isOfficialCode(code: string | null | undefined): boolean {
  return !!code && (COUNTRY.test(code) || SUBDIVISION.test(code) || LOCAL.test(code));
}

/** Codes ISO 3166-2 de l'adresse avec leur niveau OpenStreetMap, du plus fin (lvl6) au plus large (lvl3). */
function subdivisionEntries(address: Record<string, string>) {
  return Object.entries(address)
    .map(([key, value]) => ({ lvl: Number(/^ISO3166-2-lvl(\d+)$/.exec(key)?.[1]), code: String(value).toUpperCase() }))
    .filter((c) => Number.isFinite(c.lvl) && SUBDIVISION.test(c.code))
    .sort((a, b) => b.lvl - a.lvl);
}

function subdivisionCodes(address: Record<string, string>): string[] {
  return subdivisionEntries(address).map((c) => c.code).filter((code, i, all) => all.indexOf(code) === i);
}

const SUBDIVISION_TYPES = new Set(["state", "region", "county", "province", "state_district", "administrative"]);

/**
 * Niveau d'un résultat. Une limite administrative est une région si son code figure au niveau 4 de l'adresse
 * (Guadeloupe, à la fois région et département ; Bruxelles-Capitale, rendue comme « county »), une province sinon
 * (Creuse, FR-23). Une limite « administrative » plus fine que le département est une commune ; un comté
 * cérémoniel (Devon) est une province sans code à lui.
 */
export function levelFromOsm(p: OsmPlace): PlacedLevel {
  const type = p.addresstype || p.type || "";
  if (type === "country") return "NATIONAL";
  if (type === "ceremonial") return "PROVINCE";
  if (!SUBDIVISION_TYPES.has(type)) return "TOWN";
  const rank = Number(p.place_rank);
  if (type === "administrative" && (!Number.isFinite(rank) || rank > 12)) return "TOWN";
  const entries = subdivisionEntries(p.address ?? {});
  const own = entries[0]?.code;
  if (!own) return type === "state" || type === "region" ? "REGION" : "PROVINCE";
  return entries.some((e) => e.code === own && e.lvl <= 4) ? "REGION" : "PROVINCE";
}

/** Le résultat est-il lui-même la subdivision dont le code est le plus fin de l'adresse ? */
function ownsDeepestCode(p: OsmPlace): boolean {
  return (p.addresstype || p.type) !== "ceremonial";
}

/** Code national d'une commune, quand OpenStreetMap le connaît. */
function municipalityCode(country: string | null, tags: Record<string, string>): string | null {
  const raw = country === "FR" ? tags["ref:INSEE"] : country === "BE" ? tags["ref:INS"] : undefined;
  const code = raw ? `${country}:${String(raw).trim().toUpperCase()}` : null;
  return code && LOCAL.test(code) ? code : null;
}

function clean(value: string | undefined): string | undefined {
  const v = value?.trim();
  return v ? v : undefined;
}

/**
 * Place un résultat OpenStreetMap. `chosenLevel` est le niveau retenu par la personne : s'il diffère de
 * celui du résultat, on ne donne pas de code officiel (il désignerait autre chose), mais on garde les parents.
 */
export function placementFromOsm(p: OsmPlace, chosenLevel?: string): Placement {
  const address = p.address ?? {};
  const details = p.namedetails ?? {};
  const osmLevel = levelFromOsm(p);
  const level = (["NATIONAL", "REGION", "PROVINCE", "TOWN"].includes(chosenLevel ?? "") ? chosenLevel : osmLevel) as PlacedLevel;
  const country = clean(address.country_code)?.toUpperCase() ?? null;
  const countryCode = country && COUNTRY.test(country) ? country : null;
  const subdivisions = subdivisionCodes(address);

  let own: string | null = null;
  let parents: string[] = [];
  if (level === "NATIONAL") {
    own = countryCode;
  } else if (level === "REGION" || level === "PROVINCE") {
    // Pour une région ou un département, son propre code est le plus fin de l'adresse
    // (sauf un comté cérémoniel, dont l'adresse ne porte que le code de ses parents).
    const owns = ownsDeepestCode(p);
    own = owns ? subdivisions[0] ?? null : null;
    parents = [...(owns ? subdivisions.slice(1) : subdivisions), ...(countryCode ? [countryCode] : [])];
  } else {
    own = municipalityCode(countryCode, p.extratags ?? {});
    parents = [...subdivisions, ...(countryCode ? [countryCode] : [])];
  }
  if (level !== osmLevel) own = null;

  const name = clean(details.name) ?? clean(p.name) ?? clean(p.display_name?.split(",")[0]) ?? "";
  const names: Placement["names"] = {};
  const fr = clean(details["name:fr"]);
  const en = clean(details["name:en"]);
  if (fr) names.fr = fr;
  if (en) names.en = en;

  return { level, name, names, officialCode: own, parentCodes: parents };
}

/** Échappe une valeur pour un filtre `ilike` sans joker. */
export function ilikeExact(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/** Paramètres de recherche Nominatim : adresse détaillée, noms traduits et codes nationaux. */
export function nominatimSearchUrl(query: string, limit = 5): string {
  const params = new URLSearchParams({
    q: query, format: "json", addressdetails: "1", namedetails: "1", extratags: "1", limit: String(limit),
  });
  return `https://nominatim.openstreetmap.org/search?${params}`;
}
