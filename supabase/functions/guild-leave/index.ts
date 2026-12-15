// @ts-nocheck — comme guild-euro-portal : le SDK Stripe chargé depuis esm.sh n'est pas typé dans la vérification de prévisualisation.
// Quitter une guilde dont on paie encore la cotisation en euros (décision de PA, 2026-12-15 : quitter fait tout perdre,
// formule en cours comprise, sans remboursement). leave_guild refuse tant qu'un abonnement Stripe prélèverait encore
// (subscription_running) : cette fonction l'arrête sur le compte Stripe de la guilde, puis appelle leave_guild_server.
// Les abonnements de sièges payés par une entité ne sont jamais touchés (guild_leave_subscriptions les écarte).
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "npm:@supabase/supabase-js@2.57.2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const log = (step: string, details?: unknown) =>
  console.log(`[GUILD-LEAVE] ${step}${details ? ` - ${JSON.stringify(details)}` : ""}`);

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  const fail = (code: string, message: string, status = 400) => json({ code, error: message }, status);

  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const anon = createClient(url, Deno.env.get("SUPABASE_ANON_KEY") ?? "", { auth: { persistSession: false } });
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { persistSession: false } });

  try {
    const { data: userData } = await anon.auth.getUser((req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, ""));
    const user = userData?.user;
    if (!user) return fail("not_authenticated", "Not authenticated", 401);

    const body = await req.json().catch(() => ({}));
    const guildId = typeof body?.guild_id === "string" ? body.guild_id : null;
    if (!guildId || !/^[0-9a-f-]{36}$/i.test(guildId)) return fail("invalid_guild", "Invalid guild_id");

    // Le référent d'une structure transmet d'abord son rôle : vérifié avant d'arrêter quoi que ce soit chez Stripe.
    const { data: referent } = await admin.from("guild_affiliations").select("id")
      .eq("guild_id", guildId).eq("user_id", user.id).eq("role", "referent").eq("status", "validated").limit(1);
    if ((referent ?? []).length > 0) return fail("is_referent", "Transfer your referent role first.", 409);

    const { data: subs, error: subsError } = await admin.rpc("guild_leave_subscriptions", { p_guild: guildId, p_user: user.id });
    if (subsError) throw subsError;
    const ids = (subs ?? []).map((s) => s.stripe_subscription_id).filter((s) => typeof s === "string" && s.startsWith("sub_"));

    if (ids.length > 0) {
      const { data: guild } = await admin.from("guilds").select("stripe_account_ref").eq("id", guildId).maybeSingle();
      const secret = guild?.stripe_account_ref ? Deno.env.get(`STRIPE_SECRET_KEY_${guild.stripe_account_ref}`) : null;
      if (!secret) return fail("payments_not_configured", "Payments are not configured for this guild.", 503);
      const stripe = new Stripe(secret, { apiVersion: "2025-08-27.basil" });
      for (const id of ids) {
        try {
          const sub = await stripe.subscriptions.retrieve(id);
          if (sub.status !== "canceled" && sub.status !== "incomplete_expired") {
            // Arrêt immédiat, sans prorata ni facture de clôture : la période payée n'est pas remboursée.
            await stripe.subscriptions.cancel(id, { prorate: false, invoice_now: false });
          }
        } catch (e) {
          if (e?.code === "resource_missing") continue;
          throw e;
        }
      }
      log("Subscriptions canceled", { guildId, count: ids.length });
    }

    const { data, error } = await admin.rpc("leave_guild_server", { p_guild_id: guildId, p_user_id: user.id });
    if (error) {
      if (/is_referent/.test(error.message ?? "")) return fail("is_referent", "Transfer your referent role first.", 409);
      throw error;
    }
    return json({ ...(data ?? {}), subscriptions_canceled: ids.length });
  } catch (error) {
    log("ERROR", { msg: error instanceof Error ? error.message : String(error) });
    return fail("failed", "Could not leave the guild. Please try again.", 500);
  }
});
