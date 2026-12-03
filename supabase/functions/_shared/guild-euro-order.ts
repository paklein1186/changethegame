// @ts-nocheck — partagé par guild-euro-checkout (carte) et guild-euro-invoice (facture).
// Vérifie une demande d'adhésion et calcule ce qu'il y a à payer, à partir des réglages enregistrés : jamais du navigateur.
import { minPlaces, packHasPlaces, packQuote } from "./membership-packs.ts";

const MAX_QUANTITY = 500;
const MAX_AMOUNT_CENTS = 1_000_000; // 10 000 € : garde-fou contre une formule mal saisie
const MIN_AMOUNT_CENTS = 100; // sous 1 €, Stripe refuse le paiement ; une adhésion gratuite se donne à la main

/** Erreur à montrer telle quelle, avec son statut HTTP. */
export class OrderError extends Error {
  constructor(message: string, public status = 400, public code: string | null = null) {
    super(message);
  }
}

function quantity(value: unknown): number {
  const n = Number(value ?? 0);
  if (!Number.isInteger(n) || n < 0 || n > MAX_QUANTITY) {
    throw new OrderError(`Quantities must be whole numbers between 0 and ${MAX_QUANTITY}.`);
  }
  return n;
}

const SOLIDARITY_ERRORS: Record<string, string> = {
  invalid: "This solidarity code is not valid.",
  already_used: "You have already used this solidarity code.",
  exhausted: "This solidarity code has no uses left.",
};

export async function solidarityCode(admin: any, guildId: string, userId: string, planCode: string, code: string, reserve: boolean) {
  const { data, error } = await admin.rpc("use_solidarity_code", {
    _guild_id: guildId, _code: code, _user_id: userId, _plan_code: planCode, _reserve: reserve,
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  if (!row || row.reason) throw new OrderError(SOLIDARITY_ERRORS[row?.reason ?? "invalid"], 400, `solidarity_${row?.reason ?? "invalid"}`);
  return row as { use_id: string | null; amount_off_cents: number; on_renewals: boolean };
}

/** Rend l'utilisation d'un code si le paiement n'a pas pu s'ouvrir (sauf si une autre page de paiement la détient). */
export async function releaseSolidarity(admin: any, useId: string | null | undefined) {
  if (!useId) return;
  await admin.from("guild_solidarity_code_uses").update({ reserved_until: new Date().toISOString() })
    .eq("id", useId).eq("status", "reserved").is("stripe_session_id", null);
}

/** Ferme la page de paiement précédente qui portait ce code ; refuse si elle a déjà été payée. */
export async function closePreviousSession(admin: any, stripe: any, useId: string | null) {
  if (!useId) return;
  const { data: use } = await admin.from("guild_solidarity_code_uses").select("stripe_session_id").eq("id", useId).maybeSingle();
  if (!use?.stripe_session_id) return;
  const session = await stripe.checkout.sessions.retrieve(use.stripe_session_id);
  if (session.status === "complete") throw new OrderError(SOLIDARITY_ERRORS.already_used, 409, "solidarity_already_used");
  if (session.status === "open") await stripe.checkout.sessions.expire(use.stripe_session_id);
  await admin.from("guild_solidarity_code_uses").update({ stripe_session_id: null })
    .eq("id", useId).eq("stripe_session_id", use.stripe_session_id);
}

/** Attache le code à ce paiement ; faux si un autre paiement ouvert au même instant l'a pris. */
export async function claimSolidarity(admin: any, useId: string | null, patch: Record<string, unknown>): Promise<boolean> {
  if (!useId) return true;
  const { data } = await admin.from("guild_solidarity_code_uses").update(patch)
    .eq("id", useId).eq("status", "reserved").is("stripe_session_id", null).select("id");
  return !!data?.length;
}

/**
 * Vérifie guilde, candidature, formule, places et code solidaire. Le code n'est réservé (`reserve`) qu'en dernier.
 * `unitAmount` : prix de chaque période ; `firstDiscount` : réduction de la seule première période.
 */
export async function prepareOrder(admin: any, userId: string, body: any, { reserve = true }: { reserve?: boolean } = {}) {
  const guildId = typeof body?.guild_id === "string" ? body.guild_id : null;
  const planCode = typeof body?.plan_code === "string" ? body.plan_code : null;
  if (!guildId || !/^[0-9a-f-]{36}$/i.test(guildId)) throw new OrderError("Invalid guild_id");
  if (!planCode || !/^[a-z0-9_]{1,60}$/.test(planCode)) throw new OrderError("Invalid plan_code");
  let extraPersons = quantity(body?.extra_persons);
  let smallPlaces = quantity(body?.small_places);
  let largePlaces = quantity(body?.large_places);

  const { data: guild } = await admin
    .from("guilds")
    .select("id, name, euro_membership_enabled, stripe_account_ref, requires_application_before_payment, join_policy, created_by_user_id")
    .eq("id", guildId)
    .maybeSingle();
  if (!guild) throw new OrderError("Guild not found", 404);
  if (!guild.euro_membership_enabled || !guild.stripe_account_ref) {
    throw new OrderError("This guild does not accept membership payments in euros.");
  }

  // Même règle que le paiement en Coins : si la guilde filtre les entrées, il faut une candidature acceptée.
  if (guild.requires_application_before_payment || guild.join_policy === "APPROVAL_REQUIRED") {
    const { data: app } = await admin
      .from("guild_applications")
      .select("status")
      .eq("guild_id", guildId)
      .eq("applicant_user_id", userId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!app) throw new OrderError("You need to apply to this guild first.", 403);
    if (app.status !== "APPROVED") throw new OrderError("Your application has not been approved yet.", 403);
  }

  const { data: plan } = await admin
    .from("guild_membership_plans").select("*").eq("guild_id", guildId).eq("code", planCode).eq("active", true).maybeSingle();
  if (!plan) throw new OrderError("Membership plan not found", 404);

  let amount: number;
  let places: number | null = null; // nombre de places d'un pack ; null pour une formule classique
  if (plan.pack_type) {
    const quote = packQuote(plan, body?.places == null ? minPlaces(plan) : Number(body.places));
    if (!quote) throw new OrderError("Invalid number of places for this pack.");
    if (packHasPlaces(plan.pack_type)) {
      // Sans formule pour ses bénéficiaires, une place payée ne servirait à rien : on refuse avant le paiement.
      const { data: seatPlan } = await admin
        .from("guild_membership_plans").select("code").eq("guild_id", guildId).eq("code", plan.extra_person_plan_code ?? "").maybeSingle();
      if (quote.codes > 0 && !seatPlan) throw new OrderError("This pack is not fully configured; contact the guild.", 503);
      places = quote.places;
    }
    amount = quote.amountCents;
    // Chaque place à transmettre devient un code, comme les personnes supplémentaires des formules classiques.
    extraPersons = quote.codes;
    smallPlaces = 0;
    largePlaces = 0;
  } else {
    amount = plan.base_amount_cents + plan.per_extra_person_cents * extraPersons +
      plan.per_small_place_cents * smallPlaces + plan.per_large_place_cents * largePlaces;
  }
  if (amount <= 0) throw new OrderError("This plan has no amount to pay.");
  if (amount > MAX_AMOUNT_CENTS) throw new OrderError("Amount exceeds the allowed maximum; contact the guild.");

  // Les formules se cumulent : seule la même formule encore en cours, ou déjà facturée, est refusée.
  const { data: samePlan } = await admin
    .from("user_guild_plans").select("status, current_period_end, stripe_subscription_id")
    .eq("user_id", userId).eq("guild_id", guildId).eq("plan_code", planCode).maybeSingle();
  if (
    samePlan?.stripe_subscription_id &&
    ["active", "grace", "past_due"].includes(samePlan.status ?? "") &&
    (!samePlan.current_period_end || new Date(samePlan.current_period_end).getTime() > Date.now())
  ) {
    throw new OrderError("You already have this plan.", 409);
  }
  const { data: openOrders } = await admin
    .from("guild_invoice_orders").select("id").eq("user_id", userId).eq("guild_id", guildId).eq("plan_code", planCode)
    .in("status", ["creating", "open"]);
  if (openOrders?.length) throw new OrderError("An invoice is already pending for this plan.", 409, "invoice_pending");

  let solidarity = null;
  const code = typeof body?.solidarity_code === "string" ? body.solidarity_code.trim() : "";
  if (code) {
    solidarity = await solidarityCode(admin, guildId, userId, planCode, code, false);
    if (amount - solidarity.amount_off_cents < MIN_AMOUNT_CENTS) {
      throw new OrderError("This code is worth more than this membership; contact the guild.", 400, "solidarity_too_high");
    }
    if (reserve) solidarity = await solidarityCode(admin, guildId, userId, planCode, code, true);
  }
  const off = solidarity?.amount_off_cents ?? 0;

  return {
    guild, plan, places,
    /** À payer aujourd'hui, puis à chaque renouvellement. */
    dueNow: amount - off,
    unitAmount: solidarity?.on_renewals ? amount - off : amount,
    firstDiscount: solidarity && !solidarity.on_renewals ? off : 0,
    hasSolidarity: !!solidarity,
    solidarityUseId: solidarity?.use_id ?? null,
    productName: `${plan.label}${places ? ` (${places} place${places > 1 ? "s" : ""})` : ""} – ${guild.name}`,
    metadata: {
      kind: "guild_membership",
      guild_id: guildId,
      user_id: userId,
      plan_code: planCode,
      account_ref: guild.stripe_account_ref,
      extra_persons: String(extraPersons),
      small_places: String(smallPlaces),
      large_places: String(largePlaces),
      ...(places ? { pack_places: String(places) } : {}),
      ...(solidarity?.use_id ? { solidarity_use_id: solidarity.use_id } : {}),
    },
  };
}

/** Réduction de la première période seulement : un coupon Stripe à usage unique. */
export async function firstPeriodDiscount(stripe: any, order: any) {
  if (!order.firstDiscount) return {};
  const coupon = await stripe.coupons.create({
    amount_off: order.firstDiscount, currency: order.plan.currency, duration: "once", max_redemptions: 1, name: "Tarif solidaire",
  });
  return { discounts: [{ coupon: coupon.id }] };
}
