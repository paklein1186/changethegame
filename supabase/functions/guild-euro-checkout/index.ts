// @ts-nocheck — comme stripe-webhook : le SDK Stripe chargé depuis esm.sh n'est pas typé dans la vérification de prévisualisation.
// Cotisation de guilde en euros : crée une session Stripe Checkout (abonnement)
// sur le compte Stripe propre à la guilde (secret STRIPE_SECRET_KEY_<ref>).
// Le montant est toujours recalculé ici, à partir de la formule enregistrée :
// le navigateur ne fixe jamais le prix.
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "npm:@supabase/supabase-js@2.57.2";
import { claimSolidarity, closePreviousSession, firstPeriodDiscount, OrderError, prepareOrder, releaseSolidarity } from "../_shared/guild-euro-order.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const log = (step: string, details?: unknown) =>
  console.log(`[GUILD-EURO-CHECKOUT] ${step}${details ? ` - ${JSON.stringify(details)}` : ""}`);

/** N'accepte une adresse de retour que si son origine est autorisée. */
function returnUrl(requested: unknown, fallback: string): string {
  const allowed = (Deno.env.get("GUILD_CHECKOUT_RETURN_ORIGINS") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  // L'application elle-même : la page « Rejoindre » reprend là où la personne a payé.
  allowed.push(new URL(Deno.env.get("SITE_URL") ?? "https://changethegame.xyz").origin);
  // Domaines d'aperçu Lovable acceptés par défaut, pour que les brouillons reviennent sur eux-mêmes.
  const suffixes = (Deno.env.get("GUILD_CHECKOUT_RETURN_SUFFIXES") ?? ".lovableproject.com,.lovable.app")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (typeof requested === "string") {
    try {
      const u = new URL(requested);
      const suffixOk = u.protocol === "https:" && suffixes.some((s) => s.startsWith(".") && u.hostname.endsWith(s));
      if (allowed.includes(u.origin) || suffixOk) return u.toString();
    } catch {
      /* adresse invalide : on garde l'adresse par défaut */
    }
  }
  return fallback;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  const fail = (message: string, status = 400) => json({ error: message }, status);

  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const anon = createClient(url, Deno.env.get("SUPABASE_ANON_KEY") ?? "", { auth: { persistSession: false } });
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { persistSession: false } });

  let reservedUse: string | null = null;
  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return fail("Not authenticated", 401);
    const { data: userData, error: authError } = await anon.auth.getUser(authHeader.replace("Bearer ", ""));
    if (authError || !userData.user?.email) return fail("Not authenticated", 401);
    const user = userData.user;

    const body = await req.json().catch(() => ({}));
    // { preview: true } : ce qu'il y aurait à payer avec ce code solidaire, sans rien réserver.
    if (body?.preview === true) {
      const quote = await prepareOrder(admin, user.id, body, { reserve: false });
      return json({ amount_cents: quote.dueNow, renewal_cents: quote.unitAmount, currency: quote.plan.currency });
    }

    const order = await prepareOrder(admin, user.id, body);
    reservedUse = order.solidarityUseId;
    const { guild, plan, metadata } = order;
    const guildId = guild.id;

    const secretKey = Deno.env.get(`STRIPE_SECRET_KEY_${guild.stripe_account_ref}`);
    if (!secretKey) {
      log("Missing Stripe secret", { ref: guild.stripe_account_ref });
      throw new OrderError("Payments are not configured for this guild yet.", 503);
    }

    const { data: membership } = await admin
      .from("user_guild_memberships")
      .select("stripe_customer_id")
      .eq("user_id", user.id)
      .eq("guild_id", guildId)
      .maybeSingle();
    // Un client créé pour une facture porte le nom d'une organisation : il ne sert pas aux paiements personnels.
    const { data: billed } = membership?.stripe_customer_id
      ? await admin.from("guild_invoice_orders").select("id").eq("stripe_customer_id", membership.stripe_customer_id).limit(1)
      : { data: [] };
    const customerId = billed?.length ? null : membership?.stripe_customer_id;

    const siteUrl = (Deno.env.get("SITE_URL") ?? "https://changethegame.xyz").replace(/\/$/, "");
    const back = returnUrl(body?.return_url, `${siteUrl}/guilds/${guildId}`);
    const withParam = (u: string, v: string) => {
      const x = new URL(u);
      x.searchParams.set("adhesion", v);
      return x.toString();
    };

    const stripe = new Stripe(secretKey, { apiVersion: "2025-08-27.basil" });
    await closePreviousSession(admin, stripe, reservedUse);
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      ...(customerId
        ? { customer: customerId }
        : { customer_email: user.email }),
      client_reference_id: user.id,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: plan.currency,
            unit_amount: order.unitAmount,
            recurring: { interval: plan.billing_interval },
            product_data: { name: order.productName },
          },
        },
      ],
      ...(await firstPeriodDiscount(stripe, order)),
      // Un code solidaire n'est gardé qu'un peu plus d'une heure : la page de paiement expire avant.
      ...(reservedUse ? { expires_at: Math.floor(Date.now() / 1000) + 3600 } : {}),
      metadata,
      subscription_data: { metadata },
      // {CHECKOUT_SESSION_ID} est remplacé par Stripe ; il ne doit pas être encodé.
      // La page de retour le transmet à guild-euro-confirm pour activer l'adhésion sans attendre le webhook.
      success_url: `${withParam(back, "ok")}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: withParam(back, "annulee"),
      locale: "fr",
    });

    if (!(await claimSolidarity(admin, reservedUse, { stripe_session_id: session.id }))) {
      await stripe.checkout.sessions.expire(session.id);
      throw new OrderError("This solidarity code is already in use in another payment.", 409, "solidarity_busy");
    }

    log("Session created", { guildId, planCode: plan.code, amount: order.dueNow, userId: user.id });
    return json({ url: session.url, amount_cents: order.dueNow, currency: plan.currency });
  } catch (error) {
    await releaseSolidarity(admin, reservedUse).catch(() => undefined);
    if (error instanceof OrderError) return json({ error: error.message, code: error.code }, error.status);
    const msg = error instanceof Error ? error.message : String(error);
    log("ERROR", { msg });
    return fail("Payment could not be started. Please try again.", 500);
  }
});
