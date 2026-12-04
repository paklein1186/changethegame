// @ts-nocheck — comme guild-euro-portal : le SDK Stripe chargé depuis esm.sh n'est pas typé dans la vérification de prévisualisation.
// « Mon adhésion » (/rejoindre) : arrêter ou reprendre le renouvellement automatique d'une formule payée par carte.
// { guild_id, plan_code, renew: boolean }. Seule la personne qui paie l'abonnement peut le changer.
// Un virement (virement_…, paiement_…) ne se renouvelle jamais tout seul : refusé ici.
// Le webhook (customer.subscription.updated) confirme ensuite le même état ; on l'écrit tout de suite pour l'écran.
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "npm:@supabase/supabase-js@2.57.2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const log = (step: string, details?: unknown) =>
  console.log(`[GUILD-EURO-RENEWAL] ${step}${details ? ` - ${JSON.stringify(details)}` : ""}`);

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  const fail = (code: string, status = 400) => json({ error: code }, status);

  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const anon = createClient(url, Deno.env.get("SUPABASE_ANON_KEY") ?? "", { auth: { persistSession: false } });
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { persistSession: false } });

  try {
    const { data: userData } = await anon.auth.getUser((req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, ""));
    const user = userData?.user;
    if (!user) return fail("not_authenticated", 401);

    const body = await req.json().catch(() => ({}));
    const guildId = typeof body?.guild_id === "string" && /^[0-9a-f-]{36}$/i.test(body.guild_id) ? body.guild_id : null;
    const planCode = typeof body?.plan_code === "string" && body.plan_code.length <= 100 ? body.plan_code : null;
    if (!guildId || !planCode || typeof body?.renew !== "boolean") return fail("invalid_request");

    const [{ data: guild }, { data: plan }] = await Promise.all([
      admin.from("guilds").select("stripe_account_ref").eq("id", guildId).maybeSingle(),
      admin.from("user_guild_plans").select("id, status, stripe_subscription_id, payer_user_id, cancel_at_period_end")
        .eq("guild_id", guildId).eq("user_id", user.id).eq("plan_code", planCode).maybeSingle(),
    ]);
    if (!plan || !["active", "past_due"].includes(plan.status)) return fail("no_plan", 404);
    if (!plan.stripe_subscription_id?.startsWith("sub_")) return fail("not_a_card_subscription");
    if (plan.payer_user_id !== user.id) return fail("not_the_payer", 403);
    if (!guild?.stripe_account_ref) return fail("no_euro_payments");

    const secret = Deno.env.get(`STRIPE_SECRET_KEY_${guild.stripe_account_ref}`);
    if (!secret) return fail("payments_not_configured", 503);
    const stripe = new Stripe(secret, { apiVersion: "2025-08-27.basil" });

    const sub = await stripe.subscriptions.retrieve(plan.stripe_subscription_id);
    if (sub.status === "canceled") return fail("subscription_ended");
    const updated = await stripe.subscriptions.update(sub.id, {
      cancel_at_period_end: !body.renew,
      // Choix explicite de la personne : le webhook ne doit pas l'arrêter à nouveau (voir applyRenewalChoice).
      metadata: { ...(sub.metadata ?? {}), renewal_stopped: "yes", auto_renew: body.renew ? "yes" : "no" },
    });
    await admin.from("user_guild_plans").update({ cancel_at_period_end: Boolean(updated.cancel_at_period_end) }).eq("id", plan.id);
    log("Renewal changed", { guildId, planCode, renew: body.renew });
    return json({ cancel_at_period_end: Boolean(updated.cancel_at_period_end) });
  } catch (error) {
    log("ERROR", { msg: error instanceof Error ? error.message : String(error) });
    return fail("failed", 500);
  }
});
