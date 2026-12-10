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

export function levelFromOsm(p: OsmPlace): PlacedLevel {
  const type = p.addresstype || p.type;
  if (type === "country") return "NATIONAL";
  if (type === "state" || type === "region") return "REGION";
  if (type === "county" || type === "province" || type === "state_district") return "PROVINCE";
  return "TOWN";
}

/** Codes ISO 3166-2 de l'adresse, du plus fin (lvl6) au plus large (lvl3). */
function subdivisionCodes(address: Record<string, string>): string[] {
  return Object.entries(address)
    .map(([key, value]) => ({ lvl: Number(/^ISO3166-2-lvl(\d+)$/.exec(key)?.[1]), code: String(value).toUpperCase() }))
    .filter((c) => Number.isFinite(c.lvl) && SUBDIVISION.test(c.code))
    .sort((a, b) => b.lvl - a.lvl)
    .map((c) => c.code)
    .filter((code, i, all) => all.indexOf(code) === i);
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
    // Pour une région ou un département, son propre code est le plus fin de l'adresse.
    own = subdivisions[0] ?? null;
    parents = [...subdivisions.slice(1), ...(countryCode ? [countryCode] : [])];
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
