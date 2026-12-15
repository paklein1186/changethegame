// « Supprimer mon compte » (Réglages › Compte et données), décisions de PA du 2026-12-15.
// La personne est lue dans son jeton de session, jamais dans le corps de la requête. S'il reste quelque chose à
// régler, la réponse est 409 avec la liste ; sinon la base efface et anonymise, puis le compte de connexion est
// effacé. Logique et réponses : _shared/account-deletion.ts.
import { createClient } from "npm:@supabase/supabase-js@2.57.2";
import { type AccountDeletionDb, deleteAccount } from "../_shared/account-deletion.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const log = (step: string, details?: unknown) =>
  console.log(`[DELETE-MY-ACCOUNT] ${step}${details ? ` - ${JSON.stringify(details)}` : ""}`);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

  try {
    const url = Deno.env.get("SUPABASE_URL") ?? "";
    const anon = createClient(url, Deno.env.get("SUPABASE_ANON_KEY") ?? "", { auth: { persistSession: false } });
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { persistSession: false } });

    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: userData } = await anon.auth.getUser(token);
    const user = userData?.user;
    if (!user) return json({ error: "Not authenticated", code: "not_authenticated" }, 401);

    // La double confirmation de l'écran (taper DELETE) est revérifiée ici : un appel égaré n'efface rien.
    const body = await req.json().catch(() => ({}));
    if (body?.confirm !== "DELETE") return json({ error: "Confirmation required", code: "confirmation_required" }, 400);

    const result = await deleteAccount(admin as unknown as AccountDeletionDb, user.id, log);
    return json(result.body, result.status);
  } catch (e) {
    log("error", { message: e instanceof Error ? e.message : String(e) });
    return json({ error: e instanceof Error ? e.message : "Unexpected error", code: "unexpected" }, 500);
  }
});
