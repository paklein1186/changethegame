// Suppression d'un compte par un admin de la plateforme (Admin › Personnes). Même chemin que delete-my-account
// (_shared/account-deletion.ts) : les blocages s'appliquent aussi à l'admin, qui les voit dans la réponse 409 ;
// sinon la base efface et anonymise, puis le compte de connexion est effacé. Avant le 2026-12-15, seul le profil
// était effacé et tout le reste restait orphelin.
import { createClient } from "npm:@supabase/supabase-js@2.57.2";
import { type AccountDeletionDb, deleteAccount } from "../_shared/account-deletion.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const log = (step: string, details?: unknown) =>
  console.log(`[ADMIN-DELETE-USER] ${step}${details ? ` - ${JSON.stringify(details)}` : ""}`);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Unauthorized", code: "not_authenticated" }, 401);

    const url = Deno.env.get("SUPABASE_URL") ?? "";
    const callerClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY") ?? "", {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false },
    });
    const { data: { user: caller } } = await callerClient.auth.getUser();
    if (!caller) return json({ error: "Unauthorized", code: "not_authenticated" }, 401);

    // Le rôle de l'appelant, lu avec ses propres droits (chacun lit ses rôles).
    const { data: adminRoles } = await callerClient.from("user_roles").select("role").eq("user_id", caller.id);
    const roles = (adminRoles ?? []).map((r: { role: string }) => r.role);
    if (!roles.includes("admin") && !roles.includes("superadmin")) {
      return json({ error: "Forbidden: admin only", code: "forbidden" }, 403);
    }

    const body = await req.json().catch(() => ({}));
    const userId = typeof body?.userId === "string" ? body.userId : "";
    if (!UUID.test(userId)) return json({ error: "userId is required", code: "invalid_user" }, 400);
    if (userId === caller.id) {
      return json({ error: "Cannot delete yourself here: use Settings › Account and data", code: "self" }, 400);
    }

    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { persistSession: false } });
    log("requested", { by: caller.id, userId });
    const result = await deleteAccount(admin as unknown as AccountDeletionDb, userId, log);
    return json(result.body, result.status);
  } catch (e) {
    log("error", { message: e instanceof Error ? e.message : String(e) });
    return json({ error: e instanceof Error ? e.message : "Unexpected error", code: "unexpected" }, 500);
  }
});
