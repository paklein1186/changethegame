// @ts-nocheck — partagé par guild-euro-checkout (carte) et guild-membership-transfer (virement).
// Vérifie une demande d'adhésion et calcule ce qu'il y a à payer, à partir des réglages enregistrés : jamais du navigateur.
import { seatQuote } from "./seat-orders.ts";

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

async function solidarityCode(admin: any, guildId: string, userId: string, planCode: string, code: string, reserve: boolean) {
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

/** Attache le code à ce paiement ; erreur si un autre paiement ouvert au même instant l'a pris. */
export async function claimSolidarity(admin: any, useId: string | null, patch: Record<string, unknown>) {
  if (!useId) return;
  const { data } = await admin.from("guild_solidarity_code_uses").update(patch)
    .eq("id", useId).eq("status", "reserved").is("stripe_session_id", null).select("id");
  if (!data?.length) throw new OrderError("This solidarity code is already in use in another payment.", 409, "solidarity_busy");
}

const UUID = /^[0-9a-f-]{36}$/i;
const RENEW_DAYS = 90; // une commande se prolonge au plus tôt trois mois avant sa fin

/** Suite d'une commande d'entité, avec les mêmes sièges ou une partie ({ renews_order_id, seat_ids }). Le montant ne compte que ceux-là. */
async function renewalOf(admin: any, userId: string, guildId: string, plan: any, body: any) {
  if (!UUID.test(String(body.renews_order_id))) throw new OrderError("Invalid renews_order_id");
  const { data: previous } = await admin.from("guild_seat_orders").select("*")
    .eq("id", body.renews_order_id).eq("guild_id", guildId).maybeSingle();
  const { data: allowed, error } = previous?.payer_entity_id
    ? await admin.rpc("manages_entity_orders", {
      p_guild_id: guildId, p_entity_type: previous.payer_entity_type, p_entity_id: previous.payer_entity_id, p_user_id: userId,
    })
    : { data: false, error: null };
  if (error) throw error;
  // Même réponse pour une commande absente ou celle d'une autre entité.
  if (!allowed || previous.status === "pending") throw new OrderError("Order not found", 404);
  if (!plan.per_seat || previous.plan_code !== plan.code) throw new OrderError("This order uses another plan.", 409, "other_plan");
  if (["active", "past_due"].includes(previous.status) && previous.stripe_subscription_id?.startsWith("sub_") && !previous.cancel_at_period_end) {
    throw new OrderError("This order renews automatically.", 409, "renews_automatically");
  }
  const { data: rows, error: seatsError } = await admin.from("guild_membership_codes").select("id, destination, valid_until")
    .eq("order_id", previous.id).is("revoked_at", null);
  if (seatsError) throw seatsError;
  const chosen = (rows ?? []).filter((s: any) => !Array.isArray(body.seat_ids) || body.seat_ids.includes(s.id));
  if (!chosen.length) throw new OrderError("No seat to renew.", 400, "nothing_to_renew");
  const end = Math.max(...chosen.map((s: any) => Date.parse(s.valid_until)));
  if (end > Date.now() + RENEW_DAYS * 86_400_000) throw new OrderError("This order can only be renewed close to its end.", 409, "too_early");
  const members = chosen.filter((s: any) => s.destination === "membres").length;
  return {
    entity: { type: previous.payer_entity_type, id: previous.payer_entity_id },
    seats: { ok: true, members, tiers: chosen.length - members, ownSeat: false, quantity: chosen.length, amountCents: plan.base_amount_cents * chosen.length },
    // Encore en cours : payée une seule fois, la suite commence à la fin de la période actuelle.
    renews: { orderId: previous.id, seatIds: chosen.map((s: any) => s.id), running: end > Date.now() },
  };
}

/**
 * Vérifie guilde, candidature, formule, sièges et code solidaire. Le code n'est réservé (`reserve`) qu'en dernier.
 * `amount` : prix d'une période ; `dueNow` : à payer aujourd'hui ; `renewal` : à chaque renouvellement autorisé.
 */
export async function prepareOrder(admin: any, userId: string, body: any, { reserve = true }: { reserve?: boolean } = {}) {
  const guildId = typeof body?.guild_id === "string" ? body.guild_id : null;
  const planCode = typeof body?.plan_code === "string" ? body.plan_code : null;
  if (!guildId || !UUID.test(guildId)) throw new OrderError("Invalid guild_id");
  if (!planCode || !/^[a-z0-9_]{1,60}$/.test(planCode)) throw new OrderError("Invalid plan_code");
  const extraPersons = quantity(body?.extra_persons), smallPlaces = quantity(body?.small_places), largePlaces = quantity(body?.large_places);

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

  const { data: myPlans } = await admin
    .from("user_guild_plans").select("plan_code, status, current_period_end, stripe_subscription_id")
    .eq("user_id", userId).eq("guild_id", guildId);
  const running = (p: any, statuses: string[]) =>
    statuses.includes(p.status ?? "") && (!p.current_period_end || new Date(p.current_period_end).getTime() > Date.now());

  // Formule par siège : { seats_members, seats_tiers, entity_type, entity_id }. Sans entité, la personne paie pour elle.
  let seats: any = null;
  let entity: { type: string; id: string } | null = null;
  let renews: { orderId: string; seatIds: string[]; running: boolean } | null = null;
  if (body?.renews_order_id != null) ({ seats, entity, renews } = await renewalOf(admin, userId, guildId, plan, body));
  if (plan.per_seat) {
    if (!renews && (body?.entity_id != null || body?.entity_type != null)) {
      if (!["GUILD", "COMPANY"].includes(body.entity_type) || !UUID.test(String(body.entity_id))) throw new OrderError("Invalid entity");
      entity = { type: body.entity_type, id: body.entity_id };
      const { data: can, error } = await admin.rpc("can_order_seats", {
        p_guild_id: guildId, p_entity_type: entity.type, p_entity_id: entity.id, p_user_id: userId,
      });
      if (error) throw error;
      if (can === "not_found") throw new OrderError("Entity not found", 404);
      // referent_exists ou has_seats : cette personne passe par un jeton de l'entité, ou adhère pour elle-même.
      if (can !== "ok") throw new OrderError(String(can), 409, String(can));
    }
    if (!renews) seats = seatQuote(plan.base_amount_cents, {
      hasEntity: !!entity,
      members: body?.seats_members,
      tiers: body?.seats_tiers,
      // Pour soi : seule la même formule en cours compte. Au nom d'une entité : toute adhésion en cours suffit.
      alreadyMember: (myPlans ?? []).some((p: any) => running(p, entity ? ["active", "grace"] : ["active", "grace", "past_due"]) && (entity || p.plan_code === planCode)),
    });
    if (!seats.ok) throw new OrderError(seats.reason, seats.reason === "already_member" ? 409 : 400, seats.reason);

    // Un virement déjà attendu pour le même payeur : payer en plus par carte ferait payer deux fois.
    const { data: awaited } = await admin.from("guild_seat_orders").select("ordered_by, payer_entity_type, payer_entity_id")
      .eq("guild_id", guildId).eq("plan_code", planCode).eq("payment_method", "transfer").eq("status", "pending");
    if ((awaited ?? []).some((o: any) => entity
      ? o.payer_entity_type === entity.type && o.payer_entity_id === entity.id
      : !o.payer_entity_id && o.ordered_by === userId)) {
      throw new OrderError("A bank transfer is already awaited for this membership.", 409, "transfer_pending");
    }
  } else {
    // Les formules se cumulent : seule la même formule encore en cours est refusée.
    const samePlan = (myPlans ?? []).find((p: any) => p.plan_code === planCode);
    if (samePlan?.stripe_subscription_id && running(samePlan, ["active", "grace", "past_due"])) {
      throw new OrderError("You already have this plan.", 409, "already_member");
    }
  }

  const amount = seats ? seats.amountCents :
    plan.base_amount_cents +
    plan.per_extra_person_cents * extraPersons +
    plan.per_small_place_cents * smallPlaces +
    plan.per_large_place_cents * largePlaces;
  if (amount <= 0) throw new OrderError("This plan has no amount to pay.");
  if (amount > MAX_AMOUNT_CENTS) throw new OrderError("Amount exceeds the allowed maximum; contact the guild.");

  let solidarity = null;
  const code = typeof body?.solidarity_code === "string" ? body.solidarity_code.trim() : "";
  if (code) {
    solidarity = await solidarityCode(admin, guildId, userId, planCode, code, false);
    if (amount - solidarity.amount_off_cents < MIN_AMOUNT_CENTS) {
      throw new OrderError("This code is worth more than this membership; contact the guild.", 400, "solidarity_too_high");
    }
    if (reserve) solidarity = await solidarityCode(admin, guildId, userId, planCode, code, true);
  }
  // La réduction porte sur le paiement entier, pas sur chaque siège.
  const off = solidarity?.amount_off_cents ?? 0;

  return {
    guild, plan, seats, entity, renews, amount,
    dueNow: amount - off,
    renewal: solidarity?.on_renewals ? amount - off : amount,
    discount: solidarity ? { cents: off, onRenewals: !!solidarity.on_renewals } : null,
    solidarityUseId: solidarity?.use_id ?? null,
    metadata: {
      kind: "guild_membership",
      guild_id: guildId,
      user_id: userId,
      plan_code: planCode,
      account_ref: guild.stripe_account_ref,
      extra_persons: String(extraPersons),
      small_places: String(smallPlaces),
      large_places: String(largePlaces),
      ...(solidarity?.use_id ? { solidarity_use_id: solidarity.use_id } : {}),
    },
  };
}

/** Enregistre la commande de sièges, en attente de paiement. */
export async function insertSeatOrder(admin: any, userId: string, order: any, extra: Record<string, unknown> = {}) {
  const { seats, entity, plan, guild } = order;
  const { data, error } = await admin.from("guild_seat_orders").insert({
    guild_id: guild.id, plan_code: plan.code, ordered_by: userId, status: "pending",
    payer_entity_type: entity?.type ?? null, payer_entity_id: entity?.id ?? null,
    seats_members: seats.members, seats_tiers: seats.tiers, own_seat_pending: !!entity && seats.ownSeat,
    unit_amount_cents: plan.base_amount_cents, currency: plan.currency, amount_due_cents: order.dueNow,
    ...(order.solidarityUseId ? { solidarity_use_id: order.solidarityUseId } : {}),
    ...(order.renews ? { renews_order_id: order.renews.orderId, renewed_seat_ids: order.renews.seatIds } : {}),
    ...extra,
  }).select("id").single();
  if (error?.code === "23505") throw new OrderError("A bank transfer is already awaited for this membership.", 409, "transfer_pending");
  if (error) throw error;
  return data.id as string;
}

/** Réduction solidaire chez Stripe : première période seulement, ou toutes, selon le code. Un paiement unique n'a qu'une période. */
export async function stripeDiscount(stripe: any, order: any, once = false) {
  if (!order.discount) return {};
  const coupon = await stripe.coupons.create({
    amount_off: order.discount.cents, currency: order.plan.currency, duration: order.discount.onRenewals && !once ? "forever" : "once",
    max_redemptions: 1, name: "Tarif solidaire",
  });
  return { discounts: [{ coupon: coupon.id }] };
}
