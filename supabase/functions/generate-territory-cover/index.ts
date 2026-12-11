// Photos d'un territoire : de vraies photos libres de droits du lieu, jamais d'image générée
// (décision de PA, 2026-12-11 : les bannières générées étaient laides et faisaient passer une invention pour le lieu).
//
// 1. Wikidata : l'élément du lieu, trouvé par son code officiel (ISO 3166, INSEE) ou à défaut par son nom près de
//    ses coordonnées, donne sa bannière Wikivoyage (P948), son image de référence (P18), sa vue aérienne (P8592) et
//    de nuit (P3451) : des photos choisies à la main par les contributeurs.
// 2. Wikimedia Commons : les meilleures photos proches des coordonnées ou portant le nom du lieu.
// Licences libres seulement (CC0, domaine public, CC BY, CC BY-SA), format paysage, hors cartes/logos/drapeaux.
// Jusqu'à MAX_PHOTOS photos sont copiées dans le stockage avec leur crédit (stats.cover_photos) ; la page en tire une
// au hasard à chaque visite et affiche son crédit. Sans photo libre, la page montre un fond neutre.
//
// Modes : { territory_id } (une page de territoire pas encore cherchée) ; { territory_id, force: true }, { status: true }
// et { batch: true, limit? } (administrateurs : recherche par lots, territoires les plus denses d'abord).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const COVER_VERSION = 4;
const MAX_PHOTOS = 6;
const MAX_BATCH = 10;
const BATCH_BUDGET_MS = 110_000;
const COMMONS = "https://commons.wikimedia.org/w/api.php";
const WIKIDATA = "https://www.wikidata.org/w/api.php";
const UA = "changethegame-territory-cover/2.0 (https://changethegame.xyz)";
/** Wikidata properties holding hand-picked pictures of a place, best first. */
const PICTURE_PROPS = ["P948", "P18", "P8592", "P3451"];

interface Credit { author: string | null; license: string; license_url: string | null; source_url: string }
interface Photo { url: string; title: string; credit: Credit; score: number }
interface Territory { id: string; name: string; level: string; official_code: string | null; latitude: number | null; longitude: number | null; parent_id: string | null; stats: Record<string, unknown> | null }

const stripHtml = (v: unknown) => String(v ?? "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
const ALLOWED_LICENSE = /^(cc0|cc[- ]by(?![- ]?(nc|nd))|cc[- ]by[- ]sa|public domain|pd)/i;
const BAD_TITLE = /(map|carte|plan\b|logo|flag|drapeau|blason|coat[ _]of|armoiries|schema|diagram|poster|affiche|manifestation|concert|match\b|portrait|interior|intérieur|interieur|screenshot|locator|location[ _]map|icon|stamp|timbre|panneau|sign\b)/i;
const GOOD_TITLE = /(panorama|vue|view|aerial|aérien|aerien|skyline|paysage|landscape|centre|center|grand[- ]place|place\b|église|eglise|church|château|chateau|castle|rue\b|street|village|ville|town|hdr)/i;

const km = (aLat: number, aLon: number, bLat: number, bLon: number) => {
  const r = (x: number) => (x * Math.PI) / 180;
  const h = Math.sin(r(bLat - aLat) / 2) ** 2 + Math.cos(r(aLat)) * Math.cos(r(bLat)) * Math.sin(r(bLon - aLon) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};

async function getJson(url: string): Promise<any> {
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(12_000) });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

async function commonsQuery(params: Record<string, string>): Promise<any[]> {
  const j = await getJson(`${COMMONS}?${new URLSearchParams({ action: "query", format: "json", prop: "imageinfo|coordinates", iiprop: "url|size|mime|extmetadata", iiurlwidth: "1600", origin: "*", ...params })}`);
  return Object.values(j?.query?.pages ?? {}) as any[];
}

/** Wikidata property and value for an official code: country, ISO 3166-2 subdivision or French commune. */
function codeProperty(code: string | null): [string, string] | null {
  if (!code) return null;
  if (/^[A-Z]{2}$/.test(code)) return ["P297", code];
  if (/^[A-Z]{2}-[A-Z0-9]{1,3}$/.test(code)) return ["P300", code];
  const insee = code.match(/^FR:(\d[\dAB]\d{3})$/);
  return insee ? ["P374", insee[1]] : null;
}

const pointOf = (e: any) => e?.claims?.P625?.[0]?.mainsnak?.datavalue?.value as { latitude: number; longitude: number } | undefined;

/** The Wikidata item of the place: by official code, else by name with coordinates close to ours (a name alone is too ambiguous). */
async function wikidataItem(t: Territory): Promise<any | null> {
  const prop = codeProperty(t.official_code);
  if (prop) {
    const j = await getJson(`${WIKIDATA}?${new URLSearchParams({ action: "query", list: "search", srsearch: `haswbstatement:${prop[0]}=${prop[1]}`, srlimit: "1", format: "json", origin: "*" })}`);
    const id = j?.query?.search?.[0]?.title;
    if (id) {
      const e = await getJson(`${WIKIDATA}?${new URLSearchParams({ action: "wbgetentities", ids: id, props: "claims", format: "json", origin: "*" })}`);
      if (e?.entities?.[id]) return e.entities[id];
    }
  }
  if (t.latitude == null || t.longitude == null) return null;
  const maxKm = ["TOWN", "LOCALITY"].includes(t.level) ? 8 : 60;
  for (const language of ["fr", "en"]) {
    const s = await getJson(`${WIKIDATA}?${new URLSearchParams({ action: "wbsearchentities", search: t.name, language, type: "item", limit: "7", format: "json", origin: "*" })}`);
    const ids: string[] = (s?.search ?? []).map((r: any) => r.id);
    if (!ids.length) continue;
    const e = await getJson(`${WIKIDATA}?${new URLSearchParams({ action: "wbgetentities", ids: ids.join("|"), props: "claims", format: "json", origin: "*" })}`);
    for (const id of ids) {
      const p = pointOf(e?.entities?.[id]);
      if (p && km(Number(t.latitude), Number(t.longitude), p.latitude, p.longitude) <= maxKm) return e.entities[id];
    }
  }
  return null;
}

/** A Commons file page as a usable photo, or null (licence, format, size, subject). */
function asPhoto(pg: any, handPicked: boolean): Photo | null {
  const ii = pg?.imageinfo?.[0];
  if (!ii) return null;
  const meta = ii.extmetadata ?? {};
  const license = stripHtml(meta.LicenseShortName?.value);
  if (!ALLOWED_LICENSE.test(license)) return null;
  if (!/^image\/(jpeg|jpg)$/i.test(ii.mime ?? "")) return null;
  const w = Number(ii.width), h = Number(ii.height), ratio = w / h;
  // Hand-picked pictures may be Wikivoyage banners (about 7:1); searched ones must look like a landscape photo.
  if (!w || !h || w < (handPicked ? 1000 : 1600) || ratio < (handPicked ? 1.2 : 1.35) || ratio > (handPicked ? 8 : 2.8)) return null;
  const title = String(pg.title).replace(/^File:/, "");
  if (BAD_TITLE.test(title)) return null;
  return {
    url: ii.thumburl || ii.url, title, score: 0,
    credit: { author: stripHtml(meta.Artist?.value).slice(0, 80) || null, license, license_url: stripHtml(meta.LicenseUrl?.value) || null, source_url: ii.descriptionurl },
  };
}

/** Free landscape photos of the place, hand-picked ones first. */
async function findPhotos(t: Territory, parentName: string | null): Promise<Photo[]> {
  const found: Photo[] = [];
  const seen = new Set<string>();
  const add = (p: Photo | null) => { if (p && !seen.has(p.title) && found.length < MAX_PHOTOS) { seen.add(p.title); found.push(p); } };

  // 1. Pictures chosen on Wikidata for this very place.
  const item = await wikidataItem(t);
  const files: string[] = [];
  for (const prop of PICTURE_PROPS) {
    for (const c of item?.claims?.[prop] ?? []) {
      const f = c?.mainsnak?.datavalue?.value;
      if (typeof f === "string" && !files.includes(f)) files.push(f);
    }
  }
  if (files.length) {
    const pages = await commonsQuery({ titles: files.slice(0, 20).map((f) => `File:${f}`).join("|") });
    const byTitle = new Map(pages.map((pg) => [String(pg.title).replace(/^File:/, "").replace(/_/g, " "), pg]));
    for (const f of files) add(asPhoto(byTitle.get(f.replace(/_/g, " ")), true));
  }

  // 2. Best photos on Commons of the place itself: geotagged inside it, or bearing its name. Countries and
  //    continents rely on Wikidata only: a search for « <country> landscape » returned other countries.
  if (["GLOBAL", "CONTINENT", "NATIONAL"].includes(t.level) || found.length >= MAX_PHOTOS) return found;
  const hasCoords = t.latitude != null && t.longitude != null;
  const reachKm = t.level === "TOWN" || t.level === "LOCALITY" ? 6 : t.level === "PROVINCE" ? 45 : 90;
  const pages: any[] = [];
  // Quality images (reviewed by the Commons community) first, then any photo.
  pages.push(...await commonsQuery({ generator: "search", gsrsearch: `"${t.name}" filetype:bitmap incategory:Quality_images`, gsrnamespace: "6", gsrlimit: "30" }));
  const quality = new Set(pages.map((pg) => pg.title));
  if (hasCoords) {
    pages.push(...await commonsQuery({ generator: "geosearch", ggscoord: `${t.latitude}|${t.longitude}`, ggsradius: String(Math.min(reachKm, 10) * 1000), ggsnamespace: "6", ggslimit: "50" }));
  }
  pages.push(...await commonsQuery({ generator: "search", gsrsearch: `"${t.name}" ${parentName ?? ""} filetype:bitmap`, gsrnamespace: "6", gsrlimit: "40" }));

  const nameToken = fold(t.name);
  const scored: Photo[] = [];
  for (const pg of pages) {
    const p = asPhoto(pg, false);
    if (!p || EVENT_TITLE.test(p.title)) continue;
    const at = pg.coordinates?.[0];
    const named = fold(p.title).includes(nameToken);
    const distance = hasCoords && at ? km(Number(t.latitude), Number(t.longitude), at.lat, at.lon) : null;
    // A photo must show the place: taken inside it, or named after it when it has no position.
    if (distance != null ? distance > reachKm : !named) continue;
    const ii = pg.imageinfo[0];
    const ratio = Number(ii.width) / Number(ii.height);
    if (quality.has(pg.title)) p.score += 3;
    if (ratio >= 1.5 && ratio <= 2.1) p.score += 2;
    if (Number(ii.width) >= 3000) p.score += 1;
    if (GOOD_TITLE.test(p.title)) p.score += 2;
    if (named) p.score += 3;
    if (distance != null) p.score += Math.max(0, 2 - distance / reachKm * 2);
    if (p.score >= 4) scored.push(p);
  }
  // One photo per series (« Reillanne (04) 037 », « … 038 »), best first.
  const series = new Set<string>();
  scored.sort((a, b) => b.score - a.score).forEach((p) => {
    const key = fold(p.title).replace(/\.[a-z]+$/, "").replace(/[^a-z]+/g, " ").trim().slice(0, 24);
    if (series.has(key)) return;
    series.add(key);
    add(p);
  });
  return found;
}

/** Events, details and interiors: real photos, but not a view of the place. */
const EVENT_TITLE = /(tour de|grand prix|course|cycli|étape|etape|race\b|marathon|festival|carnaval|parade|croisée|ogive|vitrail|stained|détail|detail|statue|plaque|tombe|grave|organ|orgue|retable|altar|autel|nef\b|nave|museum|musée|exhibit|expo|in paris|à paris|iss0|view of earth|from space|satellite|hydro|relief|topograph|telescope)/i;

const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Copies one photo into our storage (Commons asks re-users not to hotlink heavily); null if it fails. */
async function store(sb: any, territoryId: string, index: number, photo: Photo): Promise<{ url: string; credit: Credit } | null> {
  try {
    const res = await fetch(photo.url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(20_000) });
    if (!res.ok) return null;
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.length < 20_000 || buf.length > 9_000_000) return null;
    const filePath = `territory-covers/${territoryId}-v${COVER_VERSION}-${index}.jpg`;
    const { error } = await sb.storage.from("territory-covers").upload(filePath, buf, { contentType: "image/jpeg", upsert: true });
    if (error) return null;
    return { url: sb.storage.from("territory-covers").getPublicUrl(filePath).data.publicUrl, credit: photo.credit };
  } catch {
    return null;
  }
}

async function searchCovers(sb: any, territoryId: string) {
  const { data: t } = await sb.from("territories").select("id, name, level, official_code, latitude, longitude, parent_id, stats").eq("id", territoryId).maybeSingle();
  if (!t) throw Object.assign(new Error("territory not found"), { status: 404 });
  const territory: Territory = { ...t, level: String(t.level ?? "OTHER").toUpperCase() };
  let parentName: string | null = null;
  if (t.parent_id) {
    const { data: p } = await sb.from("territories").select("name").eq("id", t.parent_id).maybeSingle();
    parentName = p?.name ?? null;
  }

  const photos = await findPhotos(territory, parentName);
  await sb.storage.createBucket("territory-covers", { public: true, fileSizeLimit: 10485760 }).catch(() => {});
  const stored = (await Promise.all(photos.map((p, i) => store(sb, territoryId, i, p)))).filter((p): p is { url: string; credit: Credit } => p !== null);

  // Generated pictures (cover_brief, cover_source "ai", or a cover without credit) are dropped with the rest.
  const stats: Record<string, unknown> = { ...((t.stats as Record<string, unknown>) ?? {}) };
  for (const k of ["cover_url", "cover_credit", "cover_brief", "cover_urls", "cover_generated_at"]) delete stats[k];
  stats.cover_photos = stored;
  stats.cover_version = COVER_VERSION;
  stats.cover_source = stored.length ? "commons" : "none";
  stats.cover_checked_at = new Date().toISOString();
  if (stored.length) {
    // Kept for older readers: the first photo and its credit.
    stats.cover_url = stored[0].url;
    stats.cover_credit = stored[0].credit;
  }
  await sb.from("territories").update({ stats }).eq("id", territoryId);
  return stored;
}

/** Density = guilds + quests + entities + pods located in the territory. */
async function densityRanking(sb: any) {
  const tables = ["guild_territories", "quest_territories", "company_territories", "pod_territories"];
  const score = new Map<string, number>();
  for (const table of tables) {
    const { data } = await sb.from(table).select("territory_id").limit(20000);
    for (const r of data ?? []) score.set(r.territory_id, (score.get(r.territory_id) ?? 0) + 1);
  }
  const { data: terr } = await sb.from("territories").select("id, name, level, stats").eq("is_deleted", false);
  return (terr ?? [])
    .map((t: any) => ({ id: t.id, name: t.name, level: t.level, score: score.get(t.id) ?? 0, version: Number(t.stats?.cover_version ?? 0) }))
    .sort((a: any, b: any) => b.score - a.score || String(a.name).localeCompare(String(b.name)));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const body = await req.json().catch(() => ({}));
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const isAdmin = async () => {
      const token = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
      const anon = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!);
      const { data: auth } = await anon.auth.getUser(token);
      if (!auth?.user) return false;
      const { data } = await sb.rpc("has_role", { _user_id: auth.user.id, _role: "admin" });
      return data === true;
    };

    // ── Admin modes: status / batch search ───────────────────────────────────
    if (body.status || body.batch) {
      if (!(await isAdmin())) return json({ error: "Forbidden" }, 403);
      const ranking = await densityRanking(sb);
      const pending = ranking.filter((r: any) => r.version < COVER_VERSION);
      if (body.status) {
        return json({ total: ranking.length, done: ranking.length - pending.length, remaining: pending.length, next: pending.slice(0, 8).map((r: any) => ({ name: r.name, level: r.level, score: r.score })) });
      }
      const limit = Math.min(Math.max(parseInt(body.limit) || 3, 1), MAX_BATCH);
      const processed: { name: string; ok: boolean; error?: string; photos?: number }[] = [];
      const startedAt = Date.now();
      for (const r of pending.slice(0, limit)) {
        if (Date.now() - startedAt > BATCH_BUDGET_MS) break;
        try {
          const photos = await searchCovers(sb, r.id);
          processed.push({ name: r.name, ok: true, photos: photos.length });
        } catch (e: any) {
          processed.push({ name: r.name, ok: false, error: String(e?.message ?? e) });
        }
      }
      const okCount = processed.filter((p) => p.ok).length;
      return json({ processed, remaining: Math.max(0, pending.length - okCount) });
    }

    // ── One territory (its page asks when it has not been searched yet) ─────────
    const { territory_id, force } = body;
    if (!territory_id) return json({ error: "territory_id is required" }, 400);
    const { data: existing } = await sb.from("territories").select("stats").eq("id", territory_id).maybeSingle();
    const stats = (existing?.stats as Record<string, unknown>) ?? {};
    if (Number(stats.cover_version ?? 0) >= COVER_VERSION && !(force && await isAdmin())) {
      return json({ photos: stats.cover_photos ?? [], cached: true });
    }
    const photos = await searchCovers(sb, territory_id);
    return json({ photos, cached: false });
  } catch (e: any) {
    console.error("Error:", e);
    return json({ error: e instanceof Error ? e.message : "Unknown error" }, e?.status ?? 500);
  }
});
