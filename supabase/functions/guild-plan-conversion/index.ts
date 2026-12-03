// @ts-nocheck — comme guild-euro-checkout : le SDK Stripe chargé depuis esm.sh n'est pas typé dans la vérification de prévisualisation.
// Réservé aux admins de la guilde. { guild_id } → aperçu, sans rien changer ; { guild_id, apply: true } → conversion
// des adhésions en cours vers les packs (voir _shared/guild-plan-conversion.ts).
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "npm:@supabase/supabase-js@2.57.2";
import { convertGuildPlans } from "../_shared/guild-plan-conversion.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const anon = createClient(url, Deno.env.get("SUPABASE_ANON_KEY") ?? "", { auth: { persistSession: false } });
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { persistSession: false } });

  try {
    const { data: auth } = await anon.auth.getUser((req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, ""));
    if (!auth?.user) return json({ error: "Not authenticated" }, 401);
    const body = await req.json().catch(() => ({}));
    const guildId = typeof body?.guild_id === "string" ? body.guild_id : "";
    if (!/^[0-9a-f-]{36}$/i.test(guildId)) return json({ error: "Invalid guild_id" }, 400);
    const { data: isAdmin } = await admin.rpc("is_guild_admin", { _guild_id: guildId, _user_id: auth.user.id });
    if (isAdmin !== true) return json({ error: "Only guild admins can convert memberships" }, 403);

    const { data: guild } = await admin.from("guilds").select("stripe_account_ref").eq("id", guildId).maybeSingle();
    const secret = guild?.stripe_account_ref ? Deno.env.get(`STRIPE_SECRET_KEY_${guild.stripe_account_ref}`) : null;
    const stripe = secret ? new Stripe(secret, { apiVersion: "2025-08-27.basil" }) : null;

    const report = await convertGuildPlans(admin, stripe, guildId, body?.apply === true);
    const ids = [...new Set(report.lines.map((l) => l.user_id))];
    const { data: profiles } = ids.length ? await admin.from("profiles").select("user_id, name").in("user_id", ids) : { data: [] };
    const names = new Map((profiles ?? []).map((p) => [p.user_id, p.name]));
    return json({ ...report, lines: report.lines.map(({ user_id, ...l }) => ({ ...l, name: names.get(user_id) ?? null })) });
  } catch (error) {
    console.log(`[GUILD-PLAN-CONVERSION] ERROR - ${error instanceof Error ? error.message : JSON.stringify(error)}`);
    return json({ error: "Conversion failed" }, 500);
  }
});
