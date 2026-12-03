// @ts-nocheck — comme stripe-webhook : le SDK Stripe chargé depuis esm.sh n'est pas typé dans la vérification de prévisualisation.
// Cotisation de guilde en euros : crée une session Stripe Checkout (abonnement)
// sur le compte Stripe propre à la guilde (secret STRIPE_SECRET_KEY_<ref>).
// Le montant est toujours recalculé ici, à partir de la formule enregistrée :
// le navigateur ne fixe jamais le prix.
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "npm:@supabase/supabase-js@2.57.2";
import { seatQuote } from "../_shared/seat-orders.ts";
import { renewalChoice, renewalNotice } from "../_shared/renewal-choice.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const log = (step: string, details?: unknown) =>
  console.log(`[GUILD-EURO-CHECKOUT] ${step}${details ? ` - ${JSON.stringify(details)}` : ""}`);

const MAX_QUANTITY = 500;
const MAX_AMOUNT_CENTS = 1_000_000; // 10 000 € : garde-fou contre une formule mal saisie

function quantity(value: unknown): number {
  const n = Number(value ?? 0);
  if (!Number.isInteger(n) || n < 0 || n > MAX_QUANTITY) throw new Error("Invalid quantity");
  return n;
}

/** N'accepte une adresse de retour que si son origine est autorisée. */
function returnUrl(requested: unknown, fallback: string): string {
  const allowed = (Deno.env.get("GUILD_CHECKOUT_RETURN_ORIGINS") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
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

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return fail("Not authenticated", 401);
    const { data: userData, error: authError } = await anon.auth.getUser(authHeader.replace("Bearer ", ""));
    if (authError || !userData.user?.email) return fail("Not authenticated", 401);
    const user = userData.user;

    const body = await req.json().catch(() => ({}));
    const guildId = typeof body?.guild_id === "string" ? body.guild_id : null;
    const planCode = typeof body?.plan_code === "string" ? body.plan_code : null;
    if (!guildId || !/^[0-9a-f-]{36}$/i.test(guildId)) return fail("Invalid guild_id");
    if (!planCode || !/^[a-z0-9_]{1,60}$/.test(planCode)) return fail("Invalid plan_code");

    let extraPersons = 0, smallPlaces = 0, largePlaces = 0;
    try {
      extraPersons = quantity(body?.extra_persons);
      smallPlaces = quantity(body?.small_places);
      largePlaces = quantity(body?.large_places);
    } catch {
      return fail(`Quantities must be whole numbers between 0 and ${MAX_QUANTITY}.`);
    }

    const { data: guild } = await admin
      .from("guilds")
      .select("id, name, euro_membership_enabled, stripe_account_ref, requires_application_before_payment, join_policy")
      .eq("id", guildId)
      .maybeSingle();
    if (!guild) return fail("Guild not found", 404);
    if (!guild.euro_membership_enabled || !guild.stripe_account_ref) {
      return fail("This guild does not accept membership payments in euros.");
    }

    const secretKey = Deno.env.get(`STRIPE_SECRET_KEY_${guild.stripe_account_ref}`);
    if (!secretKey) {
      log("Missing Stripe secret", { ref: guild.stripe_account_ref });
      return fail("Payments are not configured for this guild yet.", 503);
    }

    // Même règle que le paiement en Coins : si la guilde filtre les entrées, il faut une candidature acceptée.
    if (guild.requires_application_before_payment || guild.join_policy === "APPROVAL_REQUIRED") {
      const { data: app } = await admin
        .from("guild_applications")
        .select("status")
        .eq("guild_id", guildId)
        .eq("applicant_user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!app) return fail("You need to apply to this guild first.", 403);
      if (app.status !== "APPROVED") return fail("Your application has not been approved yet.", 403);
    }

    const { data: plan } = await admin
      .from("guild_membership_plans")
      .select("*")
      .eq("guild_id", guildId)
      .eq("code", planCode)
      .eq("active", true)
      .maybeSingle();
    if (!plan) return fail("Membership plan not found", 404);

    const { data: myPlans } = await admin
      .from("user_guild_plans")
      .select("plan_code, status, current_period_end, stripe_subscription_id")
      .eq("user_id", user.id)
      .eq("guild_id", guildId);
    const running = (p: any, statuses: string[]) =>
      statuses.includes(p.status ?? "") && (!p.current_period_end || new Date(p.current_period_end).getTime() > Date.now());

    // Formule par siège : { seats_members, seats_tiers, entity_type, entity_id }. Sans entité, la personne paie pour elle.
    let seats: any = null;
    let entity: { type: string; id: string } | null = null;
    if (plan.per_seat) {
      if (body?.entity_id != null || body?.entity_type != null) {
        if (!["GUILD", "COMPANY"].includes(body.entity_type) || !/^[0-9a-f-]{36}$/i.test(String(body.entity_id))) return fail("Invalid entity");
        entity = { type: body.entity_type, id: body.entity_id };
        const { data: can, error } = await admin.rpc("can_order_seats", {
          p_guild_id: guildId, p_entity_type: entity.type, p_entity_id: entity.id, p_user_id: user.id,
        });
        if (error) throw error;
        if (can === "not_found") return fail("Entity not found", 404);
        if (can !== "ok") return fail("referent_exists", 409);
      }
      seats = seatQuote(plan.base_amount_cents, {
        hasEntity: !!entity,
        members: body?.seats_members,
        tiers: body?.seats_tiers,
        // Pour soi : seule la même formule en cours compte. Au nom d'une entité : toute adhésion en cours suffit.
        alreadyMember: (myPlans ?? []).some((p: any) => running(p, entity ? ["active", "grace"] : ["active", "grace", "past_due"]) && (entity || p.plan_code === planCode)),
      });
      if (!seats.ok) return fail(seats.reason, seats.reason === "already_member" ? 409 : 400);
    }

    const amount = seats ? seats.amountCents :
      plan.base_amount_cents +
      plan.per_extra_person_cents * extraPersons +
      plan.per_small_place_cents * smallPlaces +
      plan.per_large_place_cents * largePlaces;
    if (amount <= 0) return fail("This plan has no amount to pay.");
    if (amount > MAX_AMOUNT_CENTS) return fail("Amount exceeds the allowed maximum; contact the guild.");

    const { data: membership } = await admin
      .from("user_guild_memberships")
      .select("stripe_customer_id, status, current_period_end")
      .eq("user_id", user.id)
      .eq("guild_id", guildId)
      .maybeSingle();

    // Les formules se cumulent : seule la même formule encore en cours est refusée.
    const samePlan = (myPlans ?? []).find((p: any) => p.plan_code === planCode);
    if (!seats && samePlan?.stripe_subscription_id && running(samePlan, ["active", "grace", "past_due"])) {
      return fail("You already have this plan.", 409);
    }

    const siteUrl = (Deno.env.get("SITE_URL") ?? "https://changethegame.xyz").replace(/\/$/, "");
    const back = returnUrl(body?.return_url, `${siteUrl}/guilds/${guildId}`);
    const withParam = (u: string, v: string) => {
      const x = new URL(u);
      x.searchParams.set("adhesion", v);
      return x.toString();
    };

    let orderId: string | null = null;
    let customerId = membership?.stripe_customer_id ?? null;
    if (seats) {
      if (entity) {
        // Le client Stripe d'une entité n'est jamais celui d'une personne : il suit l'entité quand le référent change.
        const { data: previous } = await admin.from("guild_seat_orders").select("stripe_customer_id")
          .eq("guild_id", guildId).eq("payer_entity_type", entity.type).eq("payer_entity_id", entity.id)
          .not("stripe_customer_id", "is", null).order("created_at", { ascending: false }).limit(1).maybeSingle();
        customerId = previous?.stripe_customer_id ?? null;
      }
      const { data: order, error } = await admin.from("guild_seat_orders").insert({
        guild_id: guildId, plan_code: planCode, ordered_by: user.id,
        payer_entity_type: entity?.type ?? null, payer_entity_id: entity?.id ?? null,
        seats_members: seats.members, seats_tiers: seats.tiers, own_seat_pending: !!entity && seats.ownSeat,
        unit_amount_cents: plan.base_amount_cents, currency: plan.currency,
      }).select("id").single();
      if (error) throw error;
      orderId = order.id;
    }

    const autoRenew = renewalChoice(body?.auto_renew);
    const metadata = {
      ...(orderId ? { order_id: orderId } : {}),
      kind: "guild_membership",
      guild_id: guildId,
      user_id: user.id,
      plan_code: planCode,
      account_ref: guild.stripe_account_ref,
      extra_persons: String(extraPersons),
      small_places: String(smallPlaces),
      large_places: String(largePlaces),
      auto_renew: autoRenew,
    };

    const stripe = new Stripe(secretKey, { apiVersion: "2025-08-27.basil" });
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      ...(customerId ? { customer: customerId } : { customer_email: user.email }),
      client_reference_id: user.id,
      line_items: [
        {
          quantity: seats ? seats.quantity : 1,
          price_data: {
            currency: plan.currency,
            unit_amount: seats ? plan.base_amount_cents : amount,
            recurring: { interval: plan.billing_interval },
            product_data: { name: `${plan.label} – ${guild.name}` },
          },
        },
      ],
      metadata,
      subscription_data: { metadata },
      custom_text: { submit: { message: renewalNotice(autoRenew, plan.billing_interval) } },
      // {CHECKOUT_SESSION_ID} est remplacé par Stripe ; il ne doit pas être encodé.
      // La page de retour le transmet à guild-euro-confirm pour activer l'adhésion sans attendre le webhook.
      success_url: `${withParam(back, "ok")}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: withParam(back, "annulee"),
      locale: "fr",
    });

    log("Session created", { guildId, planCode, amount, userId: user.id });
    return json({ url: session.url, amount_cents: amount, currency: plan.currency });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    log("ERROR", { msg });
    return fail("Payment could not be started. Please try again.", 500);
  }
});
