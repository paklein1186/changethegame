/**
 * Complète une fiche d'organisation sans gestionnaire depuis son propre site (PA, 2026-12-14) : brève description,
 * logo et thèmes (parmi les thèmes existants), uniquement dans les champs vides.
 *
 *   POST { company_id }       la personne qui vient d'ajouter la fiche (add_assistant_actor, create_actor_company)
 *                             ou un admin de la plateforme ;
 *   POST { company_ids: [] }  par lot, 10 fiches par appel au plus : admins de la plateforme, ou la clé de service
 *                             (import AGORA).
 *
 * La base décide (begin_company_site_reading) : qui déclenche, sur quelle fiche (sans gestionnaire), et l'adresse à
 * lire, toujours celle de la fiche, jamais une adresse envoyée dans la requête. L'écriture passe par
 * apply_company_site_reading (clé de service), qui ne remplit que les champs vides.
 */
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.57.2";
import { BOT_HEADERS, readSite, safeFetch } from "../_shared/site-reading.ts";
import {
  briefDescription, isImageResponse, logoCandidates, matchTopics, topicTexts, type TopicRow,
} from "../_shared/actor-enrichment.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const MAX_BATCH = 10;
const CONCURRENCY = 5;
const MAX_LOGO_TRIES = 3;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Comparaison à temps constant de deux secrets. */
function sameSecret(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** L'adresse donne-t-elle vraiment une image ? (redirections vérifiées comme pour les pages) */
async function imageLoads(url: string): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const out = await safeFetch(url, { signal: controller.signal, headers: BOT_HEADERS });
    if (!out) return false;
    const ok = isImageResponse(out.res.status, out.res.headers.get("content-type"), out.res.headers.get("content-length"));
    await out.res.body?.cancel();
    return ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

interface Begin { url: string; description: boolean; logo: boolean; topics: boolean }
interface Outcome { company_id: string; status: "enriched" | "nothing_found" | "skipped" | "refused" | "error"; filled?: string[]; reason?: string }

async function enrichOne(caller: SupabaseClient, service: SupabaseClient, topics: TopicRow[], companyId: string): Promise<Outcome> {
  const { data, error } = await caller.rpc("begin_company_site_reading", { p_company_id: companyId });
  if (error) return { company_id: companyId, status: "refused", reason: error.message };
  const begin = data as Begin | null;
  if (!begin?.url) return { company_id: companyId, status: "skipped" };

  let description: string | null = null;
  let logo: string | null = null;
  let topicIds: string[] = [];
  try {
    const site = await readSite(begin.url);
    if (site.ok) {
      if (begin.description) description = briefDescription(site);
      if (begin.logo) {
        // Le logo s'écrit en https seulement (une image http ne s'affiche pas sur une page https).
        const tries = logoCandidates(site.homeHtml, site.url).map((u) => u.replace(/^http:/i, "https:")).slice(0, MAX_LOGO_TRIES);
        for (const candidate of tries) {
          if (await imageLoads(candidate)) { logo = candidate; break; }
        }
      }
      if (begin.topics) topicIds = matchTopics(topicTexts(site), topics).map((m) => m.id);
    }
  } catch (e) {
    console.error("enrich-actor-company: lecture", companyId, e);
  }

  // Toujours appelée, même sans rien de trouvé : elle clôt la lecture ouverte.
  const { data: filled, error: applyError } = await service.rpc("apply_company_site_reading", {
    p_company_id: companyId, p_url: begin.url, p_description: description, p_logo_url: logo,
    p_topic_ids: topicIds.length ? topicIds : null,
  });
  if (applyError) return { company_id: companyId, status: "error", reason: applyError.message };
  const list = (filled as string[] | null) ?? [];
  return { company_id: companyId, status: list.length ? "enriched" : "nothing_found", filled: list };
}

async function pool<T, R>(items: T[], size: number, run: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await run(items[i]);
    }
  }));
  return out;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "POST seulement" }, 405);

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);
    const token = authHeader.slice("Bearer ".length).trim();

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const service = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

    let caller: SupabaseClient = service;
    let isService = sameSecret(token, serviceKey);
    if (!isService) {
      const userClient = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, {
        global: { headers: { Authorization: authHeader } },
        auth: { persistSession: false },
      });
      const { data: claims, error: claimsError } = await userClient.auth.getClaims(token);
      if (claimsError || !claims?.claims) return json({ error: "Unauthorized" }, 401);
      if (claims.claims.role === "service_role") isService = true;
      else if (!claims.claims.sub) return json({ error: "Unauthorized" }, 401);
      else caller = userClient;
    }

    const body = await req.json().catch(() => ({}));
    const raw: unknown[] = Array.isArray(body?.company_ids) ? body.company_ids : body?.company_id ? [body.company_id] : [];
    const ids = [...new Set(raw.filter((v): v is string => typeof v === "string" && UUID.test(v)))];
    if (!ids.length) return json({ error: "company_id ou company_ids requis" }, 400);
    if (ids.length > MAX_BATCH) return json({ error: `${MAX_BATCH} fiches par appel au plus` }, 400);

    // Le lot est réservé aux admins de la plateforme (et à la clé de service).
    if (Array.isArray(body?.company_ids) && !isService) {
      const { data: isAdmin, error } = await caller.rpc("can_decide_company_claim");
      if (error || isAdmin !== true) return json({ error: "Réservé aux admins de la plateforme" }, 403);
    }

    const { data: topicRows, error: topicsError } = await service
      .from("topics").select("id, slug, name, universe_type, is_deleted").eq("is_deleted", false);
    if (topicsError) throw topicsError;
    const topics = (topicRows ?? []) as TopicRow[];

    const results = await pool(ids, CONCURRENCY, (id) => enrichOne(caller, service, topics, id));
    return json({ results });
  } catch (e) {
    console.error("enrich-actor-company error:", e);
    return json({ error: "La lecture du site a échoué" }, 500);
  }
});
