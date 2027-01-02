/**
 * Les systèmes naturels d'une localité : toutes les forêts et tous les bois nommés, marais, cours d'eau, lacs, arbres
 * remarquables, réserves, reliefs marquants (PA, 2027-01-02 : « toute forêt, marécage, arbres remarquables »).
 *
 * Sources, selon le lieu : IGN et INPN en France, SPW en Wallonie, OpenStreetMap ailleurs (et pour les bois wallons),
 * Wikidata partout. On ne garde que ce qui porte un nom. Une présentation ne vient que de Wikipédia ; sans article, elle
 * reste vide (jamais de texte inventé). Chaque système garde ses identifiants d'origine (`ids`) : c'est par eux que la
 * Meuse de Namur et celle d'Andenne sont une seule fiche.
 */

import { GLOBALSIGN_INTERMEDIATE } from "./globalsign-intermediate.ts";

export const RADIUS_M = 5000;
/** Un grand massif (forêt d'Othe) se compte d'un peu plus loin : son point est au milieu, pas à la lisière. */
export const WIDE_RADIUS_M = 10_000;
export const MAX_PER_TERRITORY = 120;
/** Bruxelles compte des centaines d'arbres classés : ils ne doivent pas cacher le reste. */
export const MAX_TREES = 40;

export type SystemType =
  | "river_watershed" | "wetland_peatland" | "forest_woodland" | "grassland_meadow" | "mountain_slope" | "coastline_estuary" | "aquifer_spring" | "other";

/** Ce qu'une source a trouvé. `rank` : 1 (majeur) à 6 (très local). */
export interface Found { ids: string[]; name: string; systemType: SystemType; kingdom: "plants" | "ecosystem"; rank: number; url: string; lookup?: boolean }
export interface DetectedSystem {
  ids: string[]; wikidata_id: string | null; name: string; kingdom: string; system_type: SystemType; description: string | null; source_url: string; picture_url: string | null;
}

const NATURAL: Record<string, SystemType> = {
  wood: "forest_woodland", wetland: "wetland_peatland", water: "other", heath: "grassland_meadow", grassland: "grassland_meadow", moor: "grassland_meadow",
  peak: "mountain_slope", ridge: "mountain_slope", mountain_range: "mountain_slope", massif: "mountain_slope", valley: "mountain_slope", gorge: "mountain_slope",
  cliff: "mountain_slope", glacier: "mountain_slope", bay: "coastline_estuary", beach: "coastline_estuary", dune: "coastline_estuary", cape: "coastline_estuary", spring: "aquifer_spring",
};

/** Ce qui est nommé près du lieu ou qui le contient. */
export function overpassQuery(lat: number, lon: number): string {
  const near = `nwr(around:${RADIUS_M},${lat},${lon})["name"]`;
  const natural = `["natural"~"^(${Object.keys(NATURAL).join("|")}|tree)$"]`;
  const area = `["boundary"~"^(national_park|protected_area|forest)$"]`;
  return `[out:json][timeout:25];is_in(${lat},${lon})->.ici;(`
    + `${near}["waterway"="river"];${near}${natural};${near}["landuse"="forest"];${near}${area};${near}["leisure"="nature_reserve"];`
    + `nwr(pivot.ici)["name"]${area};nwr(pivot.ici)["name"]["landuse"="forest"];nwr(pivot.ici)["name"]["leisure"="nature_reserve"];);out tags;`;
}

/** Classes de protection de la nature (UICN 1 à 6, Natura 2000) ; les autres protègent un patrimoine bâti, une ressource… */
const NATURE_CLASS = /^(1|1a|1b|2|3|4|5|6|97)$/;

export function classify(tags: Record<string, string>): SystemType | null {
  if (tags.historic || tags.heritage || tags.building) return null;
  if (tags.waterway === "river") return "river_watershed";
  if (tags.natural === "water" && /^(basin|reservoir|canal|lock|moat|wastewater|fountain)$/.test(tags.water ?? "")) return null;
  const natural = NATURAL[tags.natural ?? ""];
  if (natural && natural !== "other") return natural;
  if (tags.landuse === "forest" || tags.boundary === "forest") return "forest_woodland";
  if (natural) return natural;
  if (tags.boundary === "national_park" || tags.leisure === "nature_reserve") return "other";
  if (tags.boundary === "protected_area" && (!tags.protect_class || NATURE_CLASS.test(tags.protect_class))) return "other";
  return null;
}

const firstUpper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function foundInOsm(elements: { type?: string; id?: number; tags?: Record<string, string> }[]): Found[] {
  return elements.flatMap(({ type, id, tags }) => {
    if (!tags?.name) return [];
    const tree = tags.natural === "tree";
    const systemType = tree ? "other" as const : classify(tags);
    if (!systemType) return [];
    const wikidata = tags.wikidata?.split(";")[0].trim() ?? "";
    const known = /^Q[1-9]\d*$/.test(wikidata);
    return [{
      ids: [...(known ? [`wikidata:${wikidata}`] : []), `osm:${type}/${id}`], name: systemType === "river_watershed" ? bare(tags.name) : firstUpper(tags.name), systemType, kingdom: tree ? "plants" as const : "ecosystem" as const,
      rank: known ? 3 : 5, url: `https://www.openstreetmap.org/${type}/${id}`,
    }];
  });
}

/* ── France : IGN (BD TOPO) et INPN ── */

/** Nature IGN → type, et rang le plus local accepté (un sommet de rang 4 est souvent un simple lieu-dit). */
const IGN: Record<string, { type: SystemType; max: number; suffix?: string }> = {
  Bois: { type: "forest_woodland", max: 6, suffix: "bois" }, Arbre: { type: "other", max: 6 }, Marais: { type: "wetland_peatland", max: 6, suffix: "marais" }, Mare: { type: "wetland_peatland", max: 6, suffix: "mare" },
  Lac: { type: "other", max: 6, suffix: "lac" }, Source: { type: "aquifer_spring", max: 6, suffix: "source" }, "Source captée": { type: "aquifer_spring", max: 4, suffix: "source" }, Cascade: { type: "river_watershed", max: 6, suffix: "cascade" },
  Baie: { type: "coastline_estuary", max: 5 }, Plage: { type: "coastline_estuary", max: 5 }, Cap: { type: "coastline_estuary", max: 5 }, Dune: { type: "coastline_estuary", max: 5 },
  Gorge: { type: "mountain_slope", max: 5 }, Grotte: { type: "mountain_slope", max: 5, suffix: "grotte" }, Montagne: { type: "mountain_slope", max: 4 }, Sommet: { type: "mountain_slope", max: 3 }, Volcan: { type: "mountain_slope", max: 5 }, Ile: { type: "other", max: 5 },
};
/** Fossés, canaux et tronçons numérotés : des ouvrages, ou des noms de gestion (« Cours d'Eau 01 de la Commune de… »). */
const ARTIFICIAL = /^(foss[ée]|canal|d[ée]rivation|bras|rigole|bief|drain|cours d'eau \d|ruisseau \d)|\b0\d\b|d[ée]rivation/i;
const bare = (name: string) => firstUpper(name.replace(/^(fleuve |rivi[eè]re )?(l'|le |la |les )/i, "").trim());

export interface Feature { properties: Record<string, any>; geometry?: { type: string; coordinates: any } | null }

function geoportail(f: Feature, lat: number, lon: number): string {
  let c = f.geometry?.coordinates;
  while (Array.isArray(c?.[0])) c = c[0];
  const [x, y] = Array.isArray(c) ? c : [lon, lat];
  return `https://www.geoportail.gouv.fr/carte?c=${Number(x).toFixed(5)},${Number(y).toFixed(5)}&z=15&permalink=yes`;
}

export function foundByIgn(features: Feature[], lat: number, lon: number): Found[] {
  return features.flatMap((f) => {
    const p = f.properties, label = String(p.toponyme ?? "").trim();
    if (!label || !p.cleabs) return [];
    const common = { ids: [`ign:${p.cleabs}`], rank: Number(p.importance) || 5, url: geoportail(f, lat, lon) };
    if (/^COURDEAU/.test(p.cleabs)) {
      return ARTIFICIAL.test(label) || /^(le |un )?(ruisseau|ru|rivi[eè]re|ravine)$/i.test(label) ? [] : [{ ...common, name: bare(label), systemType: "river_watershed" as const, kingdom: "ecosystem" as const, lookup: true }];
    }
    if (/^FORETPUB/.test(p.cleabs)) return [{ ...common, rank: 3, name: firstUpper(label), systemType: "forest_woodland" as const, kingdom: "ecosystem" as const, lookup: true }];
    const kind = IGN[p.nature];
    if (!kind || common.rank > kind.max) return [];
    // « les Fouilles » ne dit pas que c'est un marais.
    const said = kind.suffix === "bois" ? /bois|for[eê]t|taillis|futaie|[ch][eê]naie|h[eê]traie|charmaie|pin[eè]de|sapini[eè]re/i : new RegExp(kind.suffix ?? "", "i");
    const name = kind.suffix && !said.test(label) ? `${firstUpper(label)} (${kind.suffix})` : firstUpper(label);
    return [{ ...common, name, systemType: kind.type, kingdom: p.nature === "Arbre" ? "plants" as const : "ecosystem" as const, lookup: common.rank <= 3 }];
  });
}

const SMALL = new Set(["de", "du", "des", "la", "le", "les", "et", "a", "à", "au", "aux", "en", "sur", "sous", "d", "l"]);
const ACCENTS: Record<string, string> = { foret: "forêt", forets: "forêts", vallee: "vallée", vallees: "vallées", riviere: "rivière", etang: "étang", etangs: "étangs", tourbiere: "tourbière", tourbieres: "tourbières", coteau: "coteau", cote: "côte", ile: "île", iles: "îles", pres: "prés", chateau: "château", allee: "allée", chaussee: "chaussée", dreve: "drève", chene: "chêne", chenes: "chênes", hetre: "hêtre", eglise: "église", ecole: "école" };
/** « MARAIS DES NOUES D'ABANDON » → « Marais des Noues d'Abandon ». */
export function titleCase(text: string): string {
  const words = text.trim().replace(/\s+/g, " ").toLowerCase().split(/([ '’-])/);
  return firstUpper(words.map((w) => (SMALL.has(w) ? w : firstUpper(ACCENTS[w] ?? w))).join(""));
}

function typeFromWords(name: string): SystemType {
  if (/^parc /i.test(name)) return "other"; // le parc naturel de la forêt d'Anlier n'est pas une forêt
  if (/for[eê]t|bois\b|h[eê]traie|ch[eê]naie|boisement/i.test(name)) return "forest_woodland";
  if (/marais|tourbi|[eé]tang|humide|noue|fagne|mare\b|mares\b|roseli/i.test(name)) return "wetland_peatland";
  if (/pelouse|prairie|lande|pr[eé]s\b/i.test(name)) return "grassland_meadow";
  return "other";
}

/** Zones d'intérêt écologique (type 1) et réserves ou parcs, d'après l'INPN. */
export function foundByInpn(features: Feature[]): Found[] {
  return features.flatMap(({ properties: p }) => {
    const id = p.id_mnhn ?? p.id_local, label = String(p.nom_site ?? "").trim();
    if (!id || !label) return [];
    const name = label === label.toUpperCase() ? titleCase(label) : firstUpper(label);
    return [{ ids: [`inpn:${id}`], name, systemType: typeFromWords(name), kingdom: "ecosystem" as const, rank: 4, url: String(p.url_fiche ?? p.url ?? `https://inpn.mnhn.fr/espace/protege/${id}`), lookup: true }];
  });
}

/* ── Wallonie : Service public de Wallonie ── */

/**
 * Arbres remarquables, réunis par rue. L'adresse exacte mène souvent à un jardin privé et le commentaire de la liste nomme
 * parfois des particuliers : ni le numéro ni le commentaire ne sont repris.
 */
export function foundWalloonTrees(rows: Record<string, any>[]): Found[] {
  const streets = new Map<string, Record<string, any>[]>();
  for (const r of rows) {
    const street = String(r.ADRESSE ?? "").replace(/,.*$| - .*$/, "").replace(/\s+\d+\s*\w?$/, "").trim();
    if (r.ARBRHAIE === "A" && street) streets.set(street, [...(streets.get(street) ?? []), r]);
  }
  return [...streets].map(([street, trees]) => {
    const species = [...new Set(trees.map((t) => t.SPFR).filter(Boolean))] as string[];
    const what = species.length !== 1 ? "Arbres remarquables" : trees.length === 1 ? species[0] : `${species[0]} (${trees.length} arbres)`;
    // Le numéro de site recommence dans chaque commune : la rue, le site, l'arbre et l'espèce ensemble le désignent.
    const slug = (...parts: unknown[]) => plain(parts.filter((p) => p != null).join(" ")).replace(/ /g, "-");
    const ids = [...new Set(trees.map((t) => `spw-arbre:${slug(street, t.SITEAR, t.AR, t.SPFR)}`))];
    return { ids, name: `${what}, ${titleCase(street)}`, systemType: "other" as const, kingdom: "plants" as const, rank: 6, url: "https://geoportail.wallonie.be" };
  });
}

export function foundWalloonSites(rows: Record<string, any>[], layer: string): Found[] {
  return rows.flatMap((r) => {
    const label = String(r.NOM_FR ?? r.NOM ?? "").trim(), code = r.CODE_SITE ?? r.NUMDNF;
    if (!label || !code) return [];
    // « Dave (Ile de) » → « Ile de Dave »
    const name = firstUpper(label.replace(/^(.+?) \(([^)]+)\)$/, (_, a, b) => `${b}${/['’]$/.test(b) ? "" : " "}${a}`));
    return [{ ids: [`spw:${code}`], name, systemType: /zhib|ramsar/.test(layer) ? "wetland_peatland" as const : /for/.test(layer) ? "forest_woodland" as const : typeFromWords(name), kingdom: "ecosystem" as const, rank: 4, url: String(r.LIEN_SITE ?? r.URL ?? "https://biodiversite.wallonie.be"), lookup: true }];
  });
}

/** Meuse, Sambre et première catégorie se reconnaissent à leur nom d'une commune à l'autre ; les ruisseaux à leur numéro d'atlas. */
export function foundWalloonRivers(rows: Record<string, any>[]): Found[] {
  const rivers = new Map<string, Found>();
  for (const r of rows) {
    const proper = String(r.NOMA ?? "").trim(), prefix = String(r.NOMB ?? "").split(";")[0].trim();
    if (!proper || /-\d+-/.test(proper) || /canal|darse|foss|bief/i.test(`${proper} ${prefix}`)) continue;
    const major = r.CATEG === "NA" || r.CATEG === "01";
    const name = !prefix || /^(le|la|les|l['’])$/i.test(prefix) ? titleCase(proper) : firstUpper(`${prefix}${/['’]$/.test(prefix) ? "" : " "}${titleCase(proper)}`);
    const key = coreName(name), known = rivers.get(key), id = major ? `spw-riviere:${key.replace(/ /g, "-")}` : r.NUMATLAS ? `spw-atlas:${r.NUMATLAS}` : null;
    if (known) { if (id && !known.ids.includes(id)) known.ids.push(id); if (major) known.rank = 2; continue; }
    if (id) rivers.set(key, { ids: [id], name, systemType: "river_watershed", kingdom: "ecosystem", rank: major ? 2 : 5, url: "https://geoportail.wallonie.be", lookup: true });
  }
  return [...rivers.values()];
}

/* ── Rapprochement ── */

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/œ/g, "oe").replace(/\([^)]*\)/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
const GENERIC = new Set(["foret", "forets", "bois", "domaniale", "communale", "marais", "riviere", "fleuve", "ruisseau", "lac", "etang", "reserve", "naturelle", "de", "du", "des", "la", "le", "les", "l", "d", "et", "a", "au", "aux"]);
/** Ce qui distingue un nom : « Forêt d'Othe » et « forêt domaniale d'Othe » donnent « othe ». */
export function coreName(name: string): string {
  const words = plain(name).split(" "), core = words.filter((w) => !GENERIC.has(w));
  return (core.length ? core : words).join(" ");
}

/** Réunit ce que plusieurs sources ont trouvé : même identifiant, ou même nom et même type venant de sources différentes. */
export function mergeFound(list: Found[]): Found[] {
  const merged: Found[] = [];
  const sources = (f: Found) => new Set(f.ids.map((i) => i.split(":")[0]));
  const wikidata = (f: Found) => f.ids.find((i) => i.startsWith("wikidata:"));
  for (const f of [...list].sort((a, b) => a.rank - b.rank)) {
    const same = merged.find((m) => m.ids.some((i) => f.ids.includes(i)))
      ?? merged.find((m) => coreName(m.name) === coreName(f.name) && m.kingdom === f.kingdom && f.kingdom !== "plants"
        && (!wikidata(m) || !wikidata(f)) // deux identités connues et différentes : deux systèmes
        && (m.systemType === f.systemType || m.systemType === "other" || f.systemType === "other")
        && (plain(m.name) === plain(f.name) && m.systemType === f.systemType || [...sources(f)].every((s) => !sources(m).has(s))));
    if (!same) { merged.push({ ...f, ids: [...f.ids] }); continue; }
    for (const id of f.ids) if (!same.ids.includes(id)) same.ids.push(id);
    if (same.systemType === "other") same.systemType = f.systemType;
  }
  return merged;
}

export interface WikidataEntity {
  id?: string;
  labels?: Record<string, { value: string }>;
  sitelinks?: Record<string, { title: string }>;
  claims?: Record<string, { rank?: string; mainsnak?: { datavalue?: { value?: unknown } } }[]>;
}

/** Ce qui n'est pas de la nature malgré son étiquette : parc urbain, jardin, zoo, golf, commune, pays… */
const NOT_NATURE = new Set(["Q22746", "Q22698", "Q1107656", "Q167346", "Q43501", "Q1048525", "Q484170", "Q493522", "Q6256", "Q5"]);
/** Cours d'eau, forêts, zones humides, massifs, espaces protégés : ce qu'un article doit décrire pour être rapproché d'un nom. */
const CLASSES: Partial<Record<SystemType, Set<string>>> = {
  river_watershed: new Set(["Q4022", "Q47521", "Q355304", "Q573344", "Q1437299", "Q12284"]),
  forest_woodland: new Set(["Q4421", "Q3078732", "Q1865862", "Q15069452", "Q612741"]),
  wetland_peatland: new Set(["Q170321", "Q30198", "Q1437459", "Q184624", "Q2557101"]),
  mountain_slope: new Set(["Q8502", "Q46831", "Q54050", "Q207326", "Q150784", "Q35509"]),
  other: new Set(["Q23397", "Q23442", "Q3253281", "Q188025", "Q1172599"]),
};

const statements = (e: WikidataEntity, p: string) => (e.claims?.[p] ?? []).filter((c) => c.rank !== "deprecated").map((c) => c.mainsnak?.datavalue?.value as any);
const classesOf = (e: WikidataEntity) => statements(e, "P31").map((v) => v?.id as string);

/** Titres possibles d'un article pour un nom trouvé sur une carte. */
export function titlesFor(f: Found): string[] {
  const n = f.name.replace(/\s*\([^)]*\)$/, "");
  return f.systemType === "river_watershed" ? [`${n} (rivière)`, `${n} (fleuve)`, n] : [n];
}

/** L'article parle-t-il bien de ce système ? Même nature, même pays, et pas à l'autre bout du pays. */
export function matches(f: Found, e: WikidataEntity, country: string | null, lat: number, lon: number): boolean {
  const classes = classesOf(e);
  if (classes.some((c) => NOT_NATURE.has(c))) return false;
  const wanted = CLASSES[f.systemType];
  const isProtected = statements(e, "P814").length > 0 || statements(e, "P3425").length > 0;
  if (wanted ? !classes.some((c) => wanted.has(c)) && !isProtected : !isProtected) return false;
  const countries = statements(e, "P17").map((v) => v?.id);
  if (country && countries.length && !countries.includes(country)) return false;
  const at = statements(e, "P625")[0];
  if (!at) return true;
  const km = Math.hypot((at.latitude - lat) * 111, (at.longitude - lon) * 111 * Math.cos((lat * Math.PI) / 180));
  return km <= (f.systemType === "river_watershed" ? 400 : 40); // le point d'une rivière est à son embouchure
}

export const articleUrl = (lang: string, title: string) => `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`;
/** Image de Commons, réduite ; sa page de fichier porte l'auteur et la licence. */
export const commonsImage = (file: string) => `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file.replace(/ /g, "_"))}?width=960`;

/** Les premières phrases de l'article. */
export function shortIntro(text: string, max = 600): string {
  const flat = text.replace(/\s+/g, " ").replace(/\s*\(\s*[,;]?\s*\)/g, "").trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max), end = cut.lastIndexOf(". ");
  return end > max * 0.4 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}

/* ── Requêtes ── */

const AGENT = "changethegame-natural-systems/1.0 (https://changethegame.xyz)";

/** Voir globalsign-intermediate.ts. Sans cette possibilité (hors Deno), la demande part telle quelle et peut échouer. */
let walloonClient: unknown;
function walloonTrust(): Record<string, unknown> {
  const deno = (globalThis as any).Deno;
  if (!deno?.createHttpClient) return {};
  walloonClient ??= deno.createHttpClient({ caCerts: [GLOBALSIGN_INTERMEDIATE] });
  return { client: walloonClient };
}

async function getJson(url: string, init: RequestInit = {}): Promise<any> {
  const host = new URL(url).hostname;
  const res = await fetch(url, { ...init, headers: { "User-Agent": AGENT, Accept: "application/json", ...init.headers }, signal: AbortSignal.timeout(55_000), ...(host === "geoservices.wallonie.be" ? walloonTrust() : {}) } as RequestInit)
    .catch((e) => { throw new Error(`${host}: ${e instanceof Error ? e.message : e}`); });
  if (!res.ok) {
    // Le motif d'un refus est souvent dans la page renvoyée : sans lui, un « 406 » ne dit rien.
    const why = (await res.text().catch(() => "")).replace(/<(style|script)[\s\S]*?<\/\1>|<[^>]+>/gi, " ").replace(/\s+/g, " ").trim().slice(0, 160);
    throw new Error(`${host}: ${res.status}${why ? ` ${why}` : ""}`);
  }
  return res.json().catch(() => { throw new Error(`${host}: réponse illisible`); });
}

async function fromOsm(lat: number, lon: number): Promise<Found[]> {
  const osm = await getJson("https://overpass-api.de/api/interpreter", { method: "POST", body: new URLSearchParams({ data: overpassQuery(lat, lon) }) });
  // Une requête interrompue répond 200 avec une remarque et une liste partielle.
  if (osm.remark && /error|timed out/i.test(osm.remark)) throw new Error(`overpass: ${osm.remark}`);
  return foundInOsm(osm.elements ?? []);
}

/** Une couche de la Géoplateforme, filtrée autour du lieu. Une couche après l'autre : elle limite les demandes simultanées. */
async function geoplateforme(layer: string, geom: string, lat: number, lon: number, filter: (near: (m: number) => string) => string, only?: string): Promise<Feature[]> {
  const near = (m: number) => `DWITHIN(${geom},SRID=4326;POINT(${lon} ${lat}),${m},meters)`;
  const r = await getJson(`https://data.geopf.fr/wfs/ows?${new URLSearchParams({ SERVICE: "WFS", VERSION: "2.0.0", REQUEST: "GetFeature", TYPENAMES: layer, OUTPUTFORMAT: "application/json", COUNT: "500", CQL_FILTER: filter(near), ...(only ? { PROPERTYNAME: only } : {}) })}`);
  return r.features ?? [];
}

async function fromFrance(lat: number, lon: number): Promise<Found[]> {
  const natures = (list: string[]) => `nature IN (${list.map((n) => `'${n}'`).join(",")})`;
  const kinds = natures(Object.keys(IGN));
  const named = (near: (m: number) => string) => `toponyme IS NOT NULL AND ${near(RADIUS_M)}`;
  const ign: Feature[] = [];
  ign.push(...await geoplateforme("BDTOPO_V3:lieu_dit_non_habite", "geometrie", lat, lon, (near) => `${kinds} AND (${near(RADIUS_M)} OR (importance IN ('1','2') AND ${near(WIDE_RADIUS_M)}))`));
  for (const layer of ["detail_hydrographique", "plan_d_eau", "detail_orographique"]) ign.push(...await geoplateforme(`BDTOPO_V3:${layer}`, "geometrie", lat, lon, (near) => `${kinds} AND ${named(near)}`));
  for (const layer of ["foret_publique", "cours_d_eau"]) ign.push(...await geoplateforme(`BDTOPO_V3:${layer}`, "geometrie", lat, lon, named));
  const inpn: Feature[] = [];
  for (const layer of ["znieff1", "rnn", "rnr", "pn", "pnr"]) inpn.push(...await geoplateforme(`patrinat_${layer === "pn" ? "pn2" : layer}:${layer}`, "geom", lat, lon, (near) => near(layer === "znieff1" || layer.startsWith("rn") ? RADIUS_M : 1)));
  return [...foundByIgn(ign, lat, lon), ...foundByInpn(inpn)];
}

/** Là où l'on demande à l'IGN si le lieu est en France : métropole et outre-mer, voisins compris. */
const nearFrance = (lat: number, lon: number) =>
  lat > 41.2 && lat < 51.2 && lon > -5.3 && lon < 9.7 || lat > 14 && lat < 18.2 && lon > -63.2 && lon < -60.7 || lat > -21.5 && lat < -12.5 && lon > 44.9 && lon < 56 || lat > 2 && lat < 6 && lon > -54.7 && lon < -51.5;
async function isFrench(lat: number, lon: number): Promise<boolean> {
  return nearFrance(lat, lon) && (await geoplateforme("BDTOPO_V3:commune", "geometrie", lat, lon, (near) => near(1), "code_insee")).length > 0;
}
const inWallonia = (lat: number, lon: number) => lat > 49.45 && lat < 50.85 && lon > 2.8 && lon < 6.45;

async function fromWallonia(lat: number, lon: number): Promise<Found[]> {
  const rows = async (service: string, where = "1=1"): Promise<Record<string, any>[]> => {
    const r = await getJson(`https://geoservices.wallonie.be/arcgis/rest/services/${service}/query?${new URLSearchParams({
      f: "json", where, geometry: `${lon},${lat}`, geometryType: "esriGeometryPoint", inSR: "4326", distance: String(RADIUS_M), units: "esriSRUnit_Meter", spatialRel: "esriSpatialRelIntersects", outFields: "*", returnGeometry: "false",
    })}`);
    if (r.error) throw new Error(`geoservices.wallonie.be: ${r.error.message}`);
    return (r.features ?? []).map((f: any) => f.attributes);
  };
  const found = foundWalloonTrees(await rows("FAUNE_FLORE/AHREM/MapServer/0"));
  for (const [layer, kind] of [[1, "for"], [2, "rnd"], [3, "rna"], [4, "zhib"], [5, "parc"], [6, "ramsar"]] as const) found.push(...foundWalloonSites(await rows(`FAUNE_FLORE/CONSNAT/MapServer/${layer}`), kind));
  found.push(...foundWalloonSites(await rows("FAUNE_FLORE/NATURA2000/MapServer/9"), "n2000"));
  found.push(...foundWalloonRivers(await rows("EAU/RES_HYDRO_WAL_SIMPLE/MapServer/1", "CATEG IN ('NA','01','02')")));
  return found;
}

/** Forêts, zones humides, cours d'eau, arbres et reliefs que Wikidata situe près du lieu. */
async function fromWikidata(lat: number, lon: number): Promise<Found[]> {
  const kinds: [string, SystemType][] = [
    ["Q4421", "forest_woodland"], ["Q170321", "wetland_peatland"], ["Q811534", "other"], ["Q4022", "river_watershed"], ["Q23397", "other"], ["Q34038", "river_watershed"], ["Q124714", "aquifer_spring"],
    ["Q23442", "other"], ["Q8502", "mountain_slope"], ["Q150784", "mountain_slope"], ["Q179049", "other"], ["Q40080", "coastline_estuary"],
  ];
  // D'abord les natures présentes autour du lieu, puis celles qui nous concernent : dans l'ordre inverse, Bruxelles dépasse le délai.
  const around = `SERVICE wikibase:around { ?i wdt:P625 ?loc. bd:serviceParam wikibase:center "Point(${lon} ${lat})"^^geo:wktLiteral; wikibase:radius "${RADIUS_M / 1000}". } ?i wdt:P31 ?c.`;
  const sparql = `SELECT ?i (SAMPLE(?l) AS ?label) (GROUP_CONCAT(DISTINCT ?k) AS ?kinds) WHERE {
    { SELECT DISTINCT ?c ?k WHERE { hint:Query hint:optimizer "None". { SELECT DISTINCT ?c WHERE { ${around} } } VALUES ?k { ${kinds.map(([q]) => `wd:${q}`).join(" ")} } ?c wdt:P279* ?k. } }
    ${around}
    OPTIONAL { ?i rdfs:label ?fr FILTER(lang(?fr)="fr") } OPTIONAL { ?i rdfs:label ?en FILTER(lang(?en)="en") } BIND(COALESCE(?fr, ?en) AS ?l) FILTER(BOUND(?l))
  } GROUP BY ?i LIMIT 300`;
  const r = await getJson(`https://query.wikidata.org/sparql?${new URLSearchParams({ query: sparql, format: "json" })}`);
  return (r.results?.bindings ?? []).map((b: any) => {
    const id = b.i.value.split("/").pop(), found = b.kinds.value as string;
    const kind = kinds.find(([q]) => found.split(" ").some((u) => u.endsWith(`/${q}`)))!;
    return { ids: [`wikidata:${id}`], name: firstUpper(b.label.value), systemType: kind[1], kingdom: kind[0] === "Q811534" ? "plants" : "ecosystem", rank: 4, url: `https://www.wikidata.org/wiki/${id}` };
  });
}

const entityUrl = (params: Record<string, string>) => `https://www.wikidata.org/w/api.php?${new URLSearchParams({ action: "wbgetentities", props: "labels|sitelinks|claims", languages: "fr|en", format: "json", ...params })}`;
async function entitiesBy(key: "ids" | "titles", values: string[]): Promise<WikidataEntity[]> {
  const out: WikidataEntity[] = [];
  for (let i = 0; i < values.length; i += 50) {
    const r = await getJson(entityUrl({ [key]: values.slice(i, i + 50).join("|"), ...(key === "titles" ? { sites: "frwiki" } : {}) }));
    if (r.error) throw new Error(`wikidata: ${r.error.code}`);
    out.push(...Object.values(r.entities ?? {}) as WikidataEntity[]);
  }
  return out;
}

export interface Detection { systems: DetectedSystem[]; /** Sources muettes : ce qui est trouvé est gardé, la localité sera reprise. */ errors: string[] }

export async function detectNaturalSystems(lat: number, lon: number, skipOsm = false): Promise<Detection> {
  const errors: string[] = [];
  const attempt = async (source: Promise<Found[]>): Promise<Found[]> => source.catch((e) => { errors.push(e instanceof Error ? e.message : String(e)); return []; });
  const wallonia = inWallonia(lat, lon);
  // Pays inconnu (IGN muet) : ni IGN ni OpenStreetMap, la localité sera reprise.
  const france = await isFrench(lat, lon).catch((e) => { errors.push(e instanceof Error ? e.message : String(e)); return null; });
  const lists = await Promise.all([
    attempt(fromWikidata(lat, lon)), france ? attempt(fromFrance(lat, lon)) : [], wallonia && !france ? attempt(fromWallonia(lat, lon)) : [], france !== false ? [] : skipOsm ? attempt(Promise.reject(new Error("overpass-api.de: en pause"))) : attempt(fromOsm(lat, lon)),
  ]);
  const found = lists.flat();

  // Retrouver l'identité Wikidata des noms lus sur les cartes, puis lire les fiches de tout ce qui en a une.
  const wikidataIn = (f: Found) => f.ids.find((i) => i.startsWith("wikidata:"))?.slice(9) ?? null;
  const entities = new Map<string, WikidataEntity>();
  try {
    const unknown = found.filter((f) => f.lookup && !wikidataIn(f));
    const byTitle = new Map((await entitiesBy("titles", [...new Set(unknown.flatMap(titlesFor))])).filter((e) => e.id && e.sitelinks?.frwiki).map((e) => [e.sitelinks!.frwiki.title, e]));
    for (const f of unknown) {
      const e = titlesFor(f).map((t) => byTitle.get(t)).find((x) => x && matches(f, x, france ? "Q142" : null, lat, lon));
      if (e?.id) { f.ids.unshift(`wikidata:${e.id}`); entities.set(e.id, e); }
    }
    const missing = [...new Set(found.map(wikidataIn).filter((q): q is string => !!q && !entities.has(q)))];
    for (const e of await entitiesBy("ids", missing)) if (e.id) entities.set(e.id, e);
  } catch (e) { errors.push(e instanceof Error ? e.message : String(e)); }

  const isNature = (f: Found) => { const e = entities.get(wikidataIn(f) ?? ""); return !e || !classesOf(e).some((c) => NOT_NATURE.has(c)); };
  const article = (f: Found) => { const e = entities.get(wikidataIn(f) ?? ""); return e?.sitelinks?.frwiki ? { lang: "fr" as const, title: e.sitelinks.frwiki.title } : e?.sitelinks?.enwiki ? { lang: "en" as const, title: e.sitelinks.enwiki.title } : null; };
  let trees = 0;
  const kept = mergeFound(found.filter(isNature))
    .sort((a, b) => Number(!!article(b)) - Number(!!article(a)) || a.rank - b.rank || a.name.localeCompare(b.name, "fr"))
    .filter((f) => f.kingdom !== "plants" || ++trees <= MAX_TREES)
    .slice(0, MAX_PER_TERRITORY);

  const intros: Record<string, string> = {};
  try {
    for (const lang of ["fr", "en"] as const) {
      const titles = [...new Set(kept.map(article).filter((a) => a?.lang === lang).map((a) => a!.title))];
      for (let i = 0; i < titles.length; i += 20) {
        const r = await getJson(`https://${lang}.wikipedia.org/w/api.php?${new URLSearchParams({ action: "query", prop: "extracts", exintro: "1", explaintext: "1", exlimit: "20", titles: titles.slice(i, i + 20).join("|"), format: "json", formatversion: "2" })}`);
        for (const page of r.query?.pages ?? []) intros[`${lang}:${page.title}`] = page.extract ?? "";
      }
    }
  } catch (e) { errors.push(e instanceof Error ? e.message : String(e)); }

  return { errors, systems: kept.map((f) => toSystem(f, entities.get(wikidataIn(f) ?? ""), article(f), intros)) };
}

function toSystem(f: Found, e: WikidataEntity | undefined, article: { lang: "fr" | "en"; title: string } | null, intros: Record<string, string>): DetectedSystem {
  const wikidata = f.ids.find((i) => i.startsWith("wikidata:"))?.slice(9) ?? null;
  const description = article ? shortIntro(intros[`${article.lang}:${article.title}`] ?? "") || null : null;
  const image = e ? statements(e, "P18")[0] : null;
  const label = e?.labels?.fr?.value;
  return {
    ids: f.ids, wikidata_id: wikidata, name: label ? firstUpper(label) : f.name, kingdom: f.kingdom, system_type: f.systemType, description,
    source_url: article && description ? articleUrl(article.lang, article.title) : f.url, picture_url: typeof image === "string" ? commonsImage(image) : null,
  };
}
