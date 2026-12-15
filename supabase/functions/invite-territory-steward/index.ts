// Inviter quelqu'un à rejoindre les stewards d'un territoire par son e-mail (onglet d'administration du territoire).
// Décisions de PA du 2026-12-15 : une invitation n'est plus une nomination. La clé de service ne sert qu'à retrouver
// le compte par son e-mail ; l'invitation est écrite par invite_territory_steward avec les droits de l'appelant, et la
// personne invitée accepte ou refuse. Logique et réponses : _shared/territory-steward-invite.ts.
import { createClient } from "npm:@supabase/supabase-js@2.57.2";
import { inviteTerritorySteward } from "../_shared/territory-steward-invite.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

  const authHeader = req.headers.get("Authorization") ?? "";
  const caller = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });
  const { data: userData, error: authErr } = await caller.auth.getUser(authHeader.replace(/^Bearer\s+/i, ""));
  if (authErr || !userData?.user) return json({ error: "Unauthorized", code: "unauthorized" }, 401);

  let input: { email?: unknown; territory_id?: unknown } = {};
  try {
    input = await req.json();
  } catch {
    return json({ error: "Missing fields", code: "missing_fields" }, 400);
  }

  const service = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  try {
    const result = await inviteTerritorySteward({ service, caller }, userData.user.id, input);
    if (result.status >= 500) console.error("[INVITE-TERRITORY-STEWARD]", result.body);
    return json(result.body, result.status);
  } catch (err) {
    console.error("[INVITE-TERRITORY-STEWARD]", err instanceof Error ? err.message : err);
    return json({ error: "Invitation failed", code: "failed" }, 500);
  }
});
