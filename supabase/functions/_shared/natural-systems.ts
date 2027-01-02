/**
 * Les systèmes naturels d'une localité (rivières, forêts, zones humides, reliefs, réserves…), trouvés dans
 * OpenStreetMap à moins de 5 km de son centre ou autour d'elle quand ils la contiennent.
 *
 * On ne retient que ceux qui ont une identité Wikidata et un article Wikipédia : l'identité évite de créer deux fois
 * la Meuse pour Namur et pour Andenne, l'article donne une vraie présentation (jamais de texte inventé).
 */

export const RADIUS_M = 5000;
export const MAX_PER_TERRITORY = 6;

export type SystemType =
  | "river_watershed" | "wetland_peatland" | "forest_woodland" | "grassland_meadow" | "mountain_slope" | "coastline_estuary" | "aquifer_spring" | "other";

export interface Candidate { wikidataId: string; systemType: SystemType }
export interface DetectedSystem {
  wikidata_id: string; name: string; system_type: SystemType; description: string; source_url: string; picture_url: string | null;
}

const NATURAL: Record<string, SystemType> = {
  wood: "forest_woodland", wetland: "wetland_peatland", water: "other", heath: "grassland_meadow", grassland: "grassland_meadow", moor: "grassland_meadow",
  peak: "mountain_slope", ridge: "mountain_slope", mountain_range: "mountain_slope", massif: "mountain_slope", valley: "mountain_slope", gorge: "mountain_slope",
  cliff: "mountain_slope", glacier: "mountain_slope", bay: "coastline_estuary", beach: "coastline_estuary", dune: "coastline_estuary", cape: "coastline_estuary", spring: "aquifer_spring",
};

export function overpassQuery(lat: number, lon: number): string {
  const near = `nwr(around:${RADIUS_M},${lat},${lon})["wikidata"]`;
  const natural = `["natural"~"^(${Object.keys(NATURAL).join("|")})$"]`;
  const area = `["boundary"~"^(national_park|protected_area|forest)$"]`;
  return `[out:json][timeout:25];is_in(${lat},${lon})->.ici;(`
    + `${near}["waterway"="river"];${near}${natural};${near}["landuse"="forest"];${near}${area};${near}["leisure"="nature_reserve"];`
    + `nwr(pivot.ici)["wikidata"]${area};nwr(pivot.ici)["wikidata"]${natural};nwr(pivot.ici)["wikidata"]["landuse"="forest"];nwr(pivot.ici)["wikidata"]["leisure"="nature_reserve"];);out tags;`;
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

/** Une entrée par identité Wikidata ; un type précis l'emporte sur « autre ». */
export function candidatesFromOsm(elements: { tags?: Record<string, string> }[]): Candidate[] {
  const byId = new Map<string, Candidate>();
  for (const { tags } of elements) {
    const wikidataId = tags?.wikidata?.split(";")[0].trim() ?? "";
    const systemType = tags ? classify(tags) : null;
    if (!systemType || !/^Q[1-9]\d*$/.test(wikidataId)) continue;
    const known = byId.get(wikidataId);
    if (!known || known.systemType === "other") byId.set(wikidataId, { wikidataId, systemType });
  }
  return [...byId.values()];
}

export interface WikidataEntity {
  labels?: Record<string, { value: string }>;
  sitelinks?: Record<string, { title: string }>;
  claims?: Record<string, { rank?: string; mainsnak?: { datavalue?: { value?: unknown } } }[]>;
}

/** Ce qu'OpenStreetMap étiquette comme nature mais qui n'en est pas : parc urbain, jardin, zoo, golf, commune, pays… */
const NOT_NATURE = new Set(["Q22746", "Q22698", "Q1107656", "Q167346", "Q43501", "Q1048525", "Q484170", "Q493522", "Q6256", "Q5"]);

export interface Article { candidate: Candidate; lang: "fr" | "en"; title: string; name: string; image: string | null }

/** Les plus connus d'abord (nombre de Wikipédia qui en parlent), avec un article en français, sinon en anglais. */
export function chooseArticles(candidates: Candidate[], entities: Record<string, WikidataEntity>, max = MAX_PER_TERRITORY): Article[] {
  const values = (e: WikidataEntity, p: string) => (e.claims?.[p] ?? []).filter((c) => c.rank !== "deprecated").map((c) => c.mainsnak?.datavalue?.value);
  const pages = (e: WikidataEntity) => Object.keys(e.sitelinks ?? {}).filter((s) => /wiki$/.test(s) && s !== "commonswiki").length;
  const perType = new Map<SystemType, number>();
  return candidates
    .map((candidate) => ({ candidate, e: entities[candidate.wikidataId] }))
    .filter(({ e }) => e && (e.sitelinks?.frwiki || e.sitelinks?.enwiki) && !values(e, "P31").some((v) => NOT_NATURE.has((v as { id?: string })?.id ?? "")))
    .sort((a, b) => pages(b.e) - pages(a.e) || a.candidate.wikidataId.localeCompare(b.candidate.wikidataId))
    // De la variété : sans cela, cinq plages occupent toute la liste de Barcelone.
    .filter(({ candidate: { systemType } }) => {
      const n = (perType.get(systemType) ?? 0) + 1;
      perType.set(systemType, n);
      return n <= (systemType === "river_watershed" ? 3 : 2);
    })
    .slice(0, max)
    .map(({ candidate, e }) => {
      const lang = e.sitelinks?.frwiki ? "fr" as const : "en" as const;
      const title = e.sitelinks![`${lang}wiki`].title;
      const name = e.labels?.fr?.value ?? e.labels?.en?.value ?? title.replace(/\s*\([^)]*\)$/, "");
      const image = values(e, "P18")[0];
      return { candidate, lang, title, name: name.charAt(0).toUpperCase() + name.slice(1), image: typeof image === "string" ? image : null };
    });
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

export function detected(articles: Article[], intros: Record<string, string>): DetectedSystem[] {
  return articles.flatMap((a) => {
    const description = shortIntro(intros[`${a.lang}:${a.title}`] ?? "");
    return description ? [{
      wikidata_id: a.candidate.wikidataId, name: a.name, system_type: a.candidate.systemType, description,
      source_url: articleUrl(a.lang, a.title), picture_url: a.image ? commonsImage(a.image) : null,
    }] : [];
  });
}

/* ── Requêtes ── */

const AGENT = "changethegame-natural-systems/1.0 (https://changethegame.xyz)";

async function getJson(url: string, init: RequestInit = {}): Promise<any> {
  const host = new URL(url).hostname;
  const res = await fetch(url, { ...init, headers: { "User-Agent": AGENT, ...init.headers }, signal: AbortSignal.timeout(40_000) })
    .catch((e) => { throw new Error(`${host}: ${e instanceof Error ? e.message : e}`); });
  if (!res.ok) throw new Error(`${host}: ${res.status}`);
  return res.json();
}

/** Lève une erreur si une source ne répond pas : la localité sera reprise, au lieu d'être notée « rien trouvé ». */
export async function detectNaturalSystems(lat: number, lon: number): Promise<DetectedSystem[]> {
  const osm = await getJson("https://overpass-api.de/api/interpreter", { method: "POST", body: new URLSearchParams({ data: overpassQuery(lat, lon) }) });
  // Une requête interrompue répond 200 avec une remarque et une liste partielle.
  if (osm.remark && /error|timed out/i.test(osm.remark)) throw new Error(`overpass: ${osm.remark}`);
  const candidates = candidatesFromOsm(osm.elements ?? []);
  if (!candidates.length) return [];

  const entities: Record<string, WikidataEntity> = {};
  for (let i = 0; i < candidates.length; i += 50) {
    const ids = candidates.slice(i, i + 50).map((c) => c.wikidataId).join("|");
    const r = await getJson(`https://www.wikidata.org/w/api.php?${new URLSearchParams({ action: "wbgetentities", ids, props: "labels|sitelinks|claims", languages: "fr|en", format: "json" })}`);
    if (r.error) throw new Error(`wikidata: ${r.error.code}`);
    Object.assign(entities, r.entities);
  }

  const articles = chooseArticles(candidates, entities);
  const intros: Record<string, string> = {};
  for (const lang of ["fr", "en"] as const) {
    const titles = articles.filter((a) => a.lang === lang).map((a) => a.title);
    if (!titles.length) continue;
    const r = await getJson(`https://${lang}.wikipedia.org/w/api.php?${new URLSearchParams({ action: "query", prop: "extracts", exintro: "1", explaintext: "1", exlimit: "20", titles: titles.join("|"), format: "json", formatversion: "2" })}`);
    for (const page of r.query?.pages ?? []) intros[`${lang}:${page.title}`] = page.extract ?? "";
  }
  return detected(articles, intros);
}
