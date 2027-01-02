// Cherche les systèmes naturels des localités en file (territory_natural_scans) et les rattache.
//
// Appel : la base (à la création d'une localité, et toutes les 10 minutes s'il en reste), avec le secret des tâches
// planifiées, ou un admin de la plateforme. Une source qui ne répond pas laisse la localité en file pour plus tard.
import { createClient } from "npm:@supabase/supabase-js@2.57.2";
import { authenticateCronRequest } from "../_shared/cron-auth.ts";
import { detectNaturalSystems } from "../_shared/natural-systems.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const BATCH = 5;
const PAUSE_MS = 8_000;
const TIME_BUDGET_MS = 60_000; // une grande ville peut prendre une minute de plus

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const cronSecret = Deno.env.get("CRON_SECRET");
  const isCron = (!!cronSecret && req.headers.get("x-cron-secret") === cronSecret)
    || (!!Deno.env.get("LOVABLE_CRON_SECRET") && authenticateCronRequest(req) === null);
  if (!isCron) {
    const { data: auth } = await sb.auth.getUser((req.headers.get("Authorization") ?? "").replace("Bearer ", ""));
    if (!auth?.user) return json({ error: "Unauthorized" }, 401);
    const { data: isAdmin } = await sb.rpc("has_role", { _user_id: auth.user.id, _role: "admin" });
    if (isAdmin !== true) return json({ error: "Forbidden" }, 403);
  }

  const started = Date.now();
  const report = { done: 0, partial: 0, found: 0, failed: 0 };
  let osmRefuses = false; // Overpass saturé : on ne le redemande pas de tout l'appel, les autres sources continuent
  // Une localité à la fois : Overpass est un service bénévole qui limite les demandes, et un arrêt n'en perd qu'une.
  for (let n = 0; n < BATCH && Date.now() - started < TIME_BUDGET_MS; n++) {
    const { data, error } = await sb.rpc("claim_natural_scans", { p_limit: 1 });
    if (error) return json({ error: error.message, ...report }, 500);
    const place = data?.[0];
    if (!place) break;
    if (n) await new Promise((r) => setTimeout(r, PAUSE_MS));
    try {
      const { systems, errors } = await detectNaturalSystems(place.latitude, place.longitude, osmRefuses);
      osmRefuses ||= errors.some((e) => /overpass/.test(e));
      const { data: count, error: failed } = await sb.rpc("save_natural_scan", { p_territory: place.territory_id, p_systems: systems, p_error: errors.length ? errors.join(" ; ") : null });
      if (failed) throw new Error(failed.message);
      report[errors.length ? "partial" : "done"]++;
      report.found += count ?? 0;
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      console.error("detect-natural-systems", place.territory_id, message);
      await sb.rpc("fail_natural_scan", { p_territory: place.territory_id, p_error: message });
      report.failed++;
    }
  }
  return json(report);
});
