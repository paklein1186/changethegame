/**
 * Requêtes de la page « Un point sur la carte » (`/carte`), faites depuis le navigateur vers des services publics
 * sans clé. Seules les coordonnées partent, jamais l'identité de la personne. Chaque fonction lève une erreur si la
 * source ne répond pas : l'écran la distingue ainsi de « rien ici ».
 */
import { uiLanguage } from "@/lib/language";
import { placementFromOsm, type OsmPlace } from "@/lib/territoryPlacement";
import {
  climateSummary, datedPlaces, distanceKm, freeLicence, geologicPeriod, historySection, introduction, plainText, planningFrom, risksFrom, terrariumAltitude, tilePixel,
  type Climate, type DatedPlace, type PlaceInfo, type Planning, type Point, type Risk,
} from "@/lib/placePoint";

async function getJson(url: string, signal?: AbortSignal): Promise<any> {
  const limit = AbortSignal.timeout(25_000);
  const res = await fetch(url, { signal: signal ? AbortSignal.any([signal, limit]) : limit });
  if (!res.ok) throw new Error(`${new URL(url).hostname}: ${res.status}`);
  return res.json();
}
const query = (base: string, params: Record<string, string | number>) =>
  `${base}?${new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]))}`;

/* ── Où est-on ? ── */

export async function fetchPlace(p: Point, lng: string, signal?: AbortSignal): Promise<PlaceInfo | null> {
  const r = await getJson(query("https://nominatim.openstreetmap.org/reverse", {
    lat: p.lat, lon: p.lon, format: "jsonv2", zoom: 10, addressdetails: 1, extratags: 1, namedetails: 1, "accept-language": uiLanguage(lng),
  }), signal);
  if (!r || r.error) return null; // en mer
  const { officialCode, parentCodes, name } = placementFromOsm(r as OsmPlace);
  const tags = r.extratags ?? {};
  const count = Number(tags.population);
  return {
    name: r.name || name, label: r.display_name ?? "", country: r.address?.country_code?.toUpperCase() ?? null,
    codes: [officialCode, ...parentCodes].filter((c): c is string => !!c),
    wikipedia: tags.wikipedia ?? null,
    population: count > 0 ? { count, year: tags["population:date"]?.slice(0, 4) ?? null } : null,
  };
}

export interface PlaceHit { id: string; name: string; detail: string; point: Point }
export async function searchPlaces(text: string, lng: string, signal?: AbortSignal): Promise<PlaceHit[]> {
  const rows = await getJson(query("https://nominatim.openstreetmap.org/search", { q: text, format: "jsonv2", limit: 6, "accept-language": uiLanguage(lng) }), signal);
  return (rows as any[]).map((r) => ({
    id: String(r.place_id), name: r.name || r.display_name.split(",")[0], detail: r.display_name, point: { lat: Number(r.lat), lon: Number(r.lon) },
  }));
}

/* ── Histoire ── */

export interface Article { title: string; url: string; intro: string; history: string }

/** L'article du lieu, retenu seulement si ses coordonnées tombent près du point (un homonyme ne passe pas). */
export async function fetchArticle(p: Point, place: PlaceInfo, lng: string, signal?: AbortSignal): Promise<Article | null> {
  const lang = uiLanguage(lng);
  const [, tagLang, tagTitle] = /^([a-z-]+):(.+)$/.exec(place.wikipedia ?? "") ?? [];
  let title = tagLang === lang ? tagTitle : null;
  if (!title && tagTitle) {
    const r = await getJson(query(`https://${tagLang}.wikipedia.org/w/api.php`, { action: "query", prop: "langlinks", lllang: lang, titles: tagTitle, redirects: 1, format: "json", formatversion: 2, origin: "*" }), signal);
    title = r.query?.pages?.[0]?.langlinks?.[0]?.title ?? null;
  }
  const r = await getJson(query(`https://${lang}.wikipedia.org/w/api.php`, {
    action: "query", prop: "extracts|coordinates|info", titles: title ?? place.name, explaintext: 1, exsectionformat: "wiki", inprop: "url", redirects: 1, format: "json", formatversion: 2, origin: "*",
  }), signal);
  const page = r.query?.pages?.[0];
  const at = page?.coordinates?.[0];
  if (!page || page.missing || !page.extract || !at || distanceKm(p, { lat: at.lat, lon: at.lon }) > 60) return null;
  return { title: page.title, url: page.fullurl, intro: introduction(page.extract), history: historySection(page.extract) };
}

/** Les lieux datés les plus connus (nombre de pages Wikipédia) : sinon écoles et gymnases cachent la cathédrale. */
export async function fetchDatedPlaces(p: Point, lng: string, signal?: AbortSignal): Promise<DatedPlace[]> {
  const lang = uiLanguage(lng);
  const sparql = `SELECT ?i ?iLabel ?d ?p ?links WHERE {
    SERVICE wikibase:around { ?i wdt:P625 ?l. bd:serviceParam wikibase:center "Point(${p.lon} ${p.lat})"^^geo:wktLiteral; wikibase:radius "5". }
    ?i wikibase:sitelinks ?links; p:P571/psv:P571 [ wikibase:timeValue ?d; wikibase:timePrecision ?p ].
    FILTER NOT EXISTS { ?i wdt:P31 ?kind. VALUES ?kind { wd:Q184188 wd:Q18524218 wd:Q6465 } } # cantons et départements français
    SERVICE wikibase:label { bd:serviceParam wikibase:language "${lang},fr,en". }
  } ORDER BY DESC(?links) LIMIT 60`;
  const r = await getJson(query("https://query.wikidata.org/sparql", { format: "json", query: sparql }), signal);
  return datedPlaces(r.results?.bindings ?? []);
}

export interface NearbyArticle { title: string; url: string; km: number }
export async function fetchNearbyArticles(p: Point, lng: string, signal?: AbortSignal): Promise<NearbyArticle[]> {
  const host = `https://${uiLanguage(lng)}.wikipedia.org`;
  const r = await getJson(query(`${host}/w/api.php`, { action: "query", list: "geosearch", gscoord: `${p.lat}|${p.lon}`, gsradius: 10000, gslimit: 8, format: "json", formatversion: 2, origin: "*" }), signal);
  return (r.query?.geosearch ?? []).map((g: any) => ({ title: g.title, url: `${host}/?curid=${g.pageid}`, km: g.dist / 1000 }));
}

export interface PlacePhoto { id: number; title: string; thumb: string; page: string; credit: string }
export async function fetchPhotos(p: Point, signal?: AbortSignal): Promise<PlacePhoto[]> {
  const r = await getJson(query("https://commons.wikimedia.org/w/api.php", {
    action: "query", generator: "geosearch", ggsnamespace: 6, ggscoord: `${p.lat}|${p.lon}`, ggsradius: 5000, ggslimit: 20,
    prop: "imageinfo", iiprop: "url|mime|extmetadata", iiurlwidth: 330, iiextmetadatafilter: "Artist|LicenseShortName", format: "json", formatversion: 2, origin: "*",
  }), signal);
  return ((r.query?.pages ?? []) as any[])
    .filter((f) => f.imageinfo?.[0]?.mime === "image/jpeg" && freeLicence(f.imageinfo[0].extmetadata?.LicenseShortName?.value))
    .sort((a, b) => a.index - b.index).slice(0, 9)
    .map((f) => {
      const info = f.imageinfo[0], meta = info.extmetadata;
      return {
        id: f.pageid, title: f.title.replace(/^File:|\.\w+$/g, ""), thumb: info.thumburl, page: info.descriptionurl,
        credit: [plainText(meta.Artist?.value), meta.LicenseShortName.value].filter(Boolean).join(", "),
      };
    });
}

/* ── Nature ── */

export interface Species { id: number; name: string; scientific: string; count: number; photo: string | null; credit: string }
export async function fetchSpecies(p: Point, lng: string, signal?: AbortSignal): Promise<{ total: number; top: Species[] }> {
  const r = await getJson(query("https://api.inaturalist.org/v1/observations/species_counts", { lat: p.lat, lng: p.lon, radius: 5, locale: uiLanguage(lng), quality_grade: "research", per_page: 8 }), signal);
  return {
    total: r.total_results ?? 0,
    top: (r.results ?? []).map(({ count, taxon }: any) => {
      const photo = freeLicence(taxon.default_photo?.license_code) ? taxon.default_photo : null;
      return { id: taxon.id, name: taxon.preferred_common_name ?? taxon.name, scientific: taxon.name, count, photo: photo?.square_url ?? photo?.url ?? null, credit: photo?.attribution ?? "" };
    }),
  };
}

export interface ProtectedArea { kind: string; name: string; url: string | null }
/** Zones naturelles protégées ou inventoriées qui contiennent le point (France, INPN par la Géoplateforme). */
const PROTECTED = ["patrinat_pn2:pn", "patrinat_pnr:pnr", "patrinat_rnn:rnn", "patrinat_rnr:rnr", "patrinat_sic:sic", "patrinat_zps:zps", "patrinat_znieff1:znieff1", "patrinat_znieff2:znieff2"];
/** Une seule requête pour tous les types : l'IGN limite les demandes simultanées, que la carte utilise déjà. */
export async function fetchProtectedAreas(p: Point, signal?: AbortSignal): Promise<ProtectedArea[]> {
  const features = await layersAt(p, PROTECTED.map((type) => [type, "geom", "nom_site,url_fiche"]), signal);
  return features.map((f) => ({
    kind: String(f.id).split(".")[0], name: (f.properties.nom_site ?? "").trim(),
    url: /^https?:\/\//.test(f.properties.url_fiche ?? "") ? f.properties.url_fiche : null,
  })).filter((a) => a.name);
}

/* ── Terrain et climat ── */

export async function fetchAltitude(p: Point, country: string | null, signal?: AbortSignal): Promise<number | null> {
  if (country === "FR") {
    const r = await getJson(query("https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json", { lon: p.lon, lat: p.lat, resource: "ign_rge_alti_wld", zonly: "false" }), signal);
    const z = Number(r.elevations?.[0]?.z);
    if (Number.isFinite(z) && z > -1000) return z;
  }
  const zoom = 13, t = tilePixel(p, zoom);
  const res = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${zoom}/${t.x}/${t.y}.png`, { signal });
  if (!res.ok) throw new Error(`terrarium: ${res.status}`);
  const image = await createImageBitmap(await res.blob(), { colorSpaceConversion: "none" });
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(image, 0, 0);
  const [r, g, b] = ctx.getImageData(t.px, t.py, 1, 1).data;
  return terrariumAltitude(r, g, b);
}

export interface Geology { period: string; oldest: number; youngest: number }
export async function fetchGeology(p: Point, signal?: AbortSignal): Promise<Geology | null> {
  const r = await getJson(query("https://macrostrat.org/api/v2/geologic_units/map", { lat: p.lat, lng: p.lon }), signal);
  const unit = (r.success?.data ?? []).find((u: any) => Number.isFinite(Number(u.b_age)) && Number(u.b_age) > 0);
  return unit ? { period: geologicPeriod(Number(unit.b_age), Number(unit.t_age)), oldest: Number(unit.b_age), youngest: Number(unit.t_age) } : null;
}

export async function fetchClimate(p: Point, signal?: AbortSignal): Promise<Climate | null> {
  const end = new Date().getFullYear() - 2; // dernière année sûrement complète
  const r = await getJson(query("https://power.larc.nasa.gov/api/temporal/monthly/point", { parameters: "T2M,PRECTOTCORR", community: "AG", longitude: p.lon, latitude: p.lat, format: "JSON", start: 1981, end }), signal);
  const s = r.properties?.parameter;
  return s ? climateSummary(s.T2M ?? {}, s.PRECTOTCORR ?? {}) : null;
}

/* ── Parcelle, urbanisme et risques (France) ── */

/** Plusieurs couches de l'IGN au même point, en une requête (les demandes simultanées sont limitées). */
async function layersAt(p: Point, layers: [type: string, geometry: string, properties?: string][], signal?: AbortSignal): Promise<any[]> {
  const r = await getJson(query("https://data.geopf.fr/wfs", {
    SERVICE: "WFS", VERSION: "2.0.0", REQUEST: "GetFeature", OUTPUTFORMAT: "application/json", SRSNAME: "EPSG:4326", COUNT: 100,
    TYPENAMES: layers.map(([type]) => `(${type})`).join(""),
    ...(layers.every((l) => l[2]) ? { PROPERTYNAME: layers.map((l) => `(${l[2]})`).join("") } : {}),
    CQL_FILTER: layers.map(([, geometry]) => `INTERSECTS(${geometry},SRID=4326;POINT(${p.lon} ${p.lat}))`).join(";"),
  }), signal);
  return r.features ?? [];
}

export interface Parcel { reference: string; area: number | null; geometry: GeoJSON.Geometry }
/** La parcelle sous le point, lue sur le plan cadastral (le géocodeur de l'IGN rendait parfois une voisine). */
export async function fetchParcel(p: Point, signal?: AbortSignal): Promise<Parcel | null> {
  const [f] = await layersAt(p, [["CADASTRALPARCELS.PARCELLAIRE_EXPRESS:parcelle", "geom"]], signal);
  if (!f) return null;
  const { section, numero, contenance } = f.properties;
  return { reference: `${section} ${Number(numero)}`, area: Number(contenance) > 0 ? Number(contenance) : null, geometry: f.geometry };
}

export async function fetchPlanning(p: Point, signal?: AbortSignal): Promise<Planning> {
  return planningFrom(await layersAt(p, [
    ["wfs_du:zone_urba", "the_geom", "libelle,libelong,typezone,datvalid,gpu_doc_id"],
    ["wfs_du:document", "the_geom", "du_type,gpu_doc_id"],
    ["wfs_du:municipality", "the_geom", "name,is_rnu"],
    ["wfs_sup:assiette_sup_s", "the_geom", "suptype,nomsuplitt"],
  ], signal));
}

/** Risques recensés par l'État à cette adresse. Géorisques ferme certains longs week-ends : la fiche le signale alors. */
export async function fetchRisks(p: Point, signal?: AbortSignal): Promise<Risk[]> {
  return risksFrom(await getJson(query("https://georisques.gouv.fr/api/v1/resultats_rapport_risque", { latlon: `${p.lon},${p.lat}` }), signal));
}
