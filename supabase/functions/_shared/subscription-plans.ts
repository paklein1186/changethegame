// Plans d'abonnement : ce que le serveur décide seul (offre du 2026-12-15, migration 20270119240000).
// Le navigateur ne donne que le code du plan, l'intervalle et, pour Structure, les sièges et l'entité payeuse ;
// le prix vient de subscription_plans, la remise sociétaire de subscription_payer_is_member.

export type BillingInterval = "month" | "year";
export type PayerEntityType = "company" | "guild";

/** Les plans payants offerts (TERRITORY_BUILDER s'affiche « Territoire »). */
export const PAID_PLAN_CODES = ["PRO", "STRUCTURE", "TERRITORY_BUILDER"] as const;
export type PaidPlanCode = (typeof PAID_PLAN_CODES)[number];

/** Au-delà, la demande est refusée : une structure plus grande passe par PA. */
export const MAX_STRUCTURE_SEATS = 500;

export interface PlanCheckoutRequest {
  planCode: PaidPlanCode;
  interval: BillingInterval;
  seats: number;
  payer: { type: PayerEntityType; id: string } | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Lit la demande du navigateur. Tout identifiant de prix envoyé est ignoré. */
export function parsePlanCheckoutBody(body: Record<string, unknown>): PlanCheckoutRequest | { error: string } {
  const planCode = typeof body.planCode === "string" ? body.planCode.toUpperCase() : "";
  if (!(PAID_PLAN_CODES as readonly string[]).includes(planCode)) return { error: "invalid_plan" };
  const interval = body.interval === "year" ? "year" : body.interval === "month" || body.interval === undefined ? "month" : null;
  if (!interval) return { error: "invalid_interval" };
  if (planCode !== "STRUCTURE") return { planCode: planCode as PaidPlanCode, interval, seats: 1, payer: null };

  const seats = typeof body.seats === "number" ? body.seats : Number(body.seats);
  if (!Number.isInteger(seats) || seats < 1 || seats > MAX_STRUCTURE_SEATS) return { error: "invalid_seats" };
  const type = body.payerType === "company" || body.payerType === "guild" ? body.payerType : null;
  const id = typeof body.payerId === "string" && UUID.test(body.payerId) ? body.payerId : null;
  if (!type || !id) return { error: "invalid_payer" };
  return { planCode: "STRUCTURE", interval, seats, payer: { type, id } };
}

export interface PlanPriceRow {
  code: string;
  name: string;
  monthly_price_amount: number | string | null;
  yearly_price_amount: number | string | null;
  monthly_price_currency: string | null;
  price_per_seat: boolean | null;
  min_seats: number | null;
  member_discount_percent: number | string | null;
  is_public: boolean | null;
}

export interface PlanQuote {
  currency: string;
  unitAmountCents: number;
  quantity: number;
  /** Remise sociétaire appliquée par un coupon Stripe (pourcentage), 0 sans remise. */
  discountPercent: number;
  /** Total avant remise, en centimes. */
  subtotalCents: number;
  /** Total après remise, arrondi au centime comme Stripe (au plus proche). */
  totalCents: number;
}

/** Prix d'un plan, depuis la ligne de la base. Refuse un plan hors offre ou sans prix pour l'intervalle. */
export function quotePlan(plan: PlanPriceRow, interval: BillingInterval, seats: number, isMember: boolean): PlanQuote | { error: string } {
  if (!plan.is_public || !(PAID_PLAN_CODES as readonly string[]).includes(plan.code)) return { error: "plan_not_offered" };
  const raw = interval === "year" ? plan.yearly_price_amount : plan.monthly_price_amount;
  const amount = Number(raw);
  if (raw === null || raw === undefined || !Number.isFinite(amount) || amount <= 0) return { error: "price_missing" };
  const perSeat = !!plan.price_per_seat;
  const quantity = perSeat ? seats : 1;
  if (perSeat && quantity < Math.max(1, plan.min_seats ?? 1)) return { error: "too_few_seats" };
  const unitAmountCents = Math.round(amount * 100);
  const percent = isMember ? Math.max(0, Math.min(100, Number(plan.member_discount_percent) || 0)) : 0;
  const subtotalCents = unitAmountCents * quantity;
  return {
    currency: (plan.monthly_price_currency || "EUR").toLowerCase(),
    unitAmountCents,
    quantity,
    discountPercent: percent,
    subtotalCents,
    totalCents: Math.round(subtotalCents * (1 - percent / 100)),
  };
}

/** Le coupon Stripe de la remise sociétaire (créé par le serveur s'il manque, en mode test comme en production). */
export function memberCouponId(percent: number): string {
  return `ctg-societaire-${Math.round(percent * 100) / 100}`.replace(".", "-");
}

/** Fin de la période en cours (API 2025-08-27.basil : sur l'élément, plus sur l'abonnement). */
export function subscriptionPeriodEnd(sub: {
  current_period_end?: number | null;
  items?: { data?: { current_period_end?: number | null }[] };
}): string | null {
  const end = sub.current_period_end ?? sub.items?.data?.[0]?.current_period_end ?? null;
  return typeof end === "number" && end > 0 ? new Date(end * 1000).toISOString() : null;
}

/** Sièges d'un abonnement (quantité de son élément). */
export function subscriptionSeats(sub: { items?: { data?: { quantity?: number | null }[] } }): number | null {
  const q = sub.items?.data?.[0]?.quantity;
  return typeof q === "number" && q >= 1 ? q : null;
}

/** L'abonnement d'une facture (basil : invoice.parent.subscription_details ; avant : invoice.subscription). */
export function invoiceSubscriptionId(invoice: {
  subscription?: string | { id: string } | null;
  parent?: { subscription_details?: { subscription?: string | { id: string } | null } | null } | null;
}): string | null {
  const s = invoice.parent?.subscription_details?.subscription ?? invoice.subscription ?? null;
  if (!s) return null;
  return typeof s === "string" ? s : s.id ?? null;
}

/** Au renouvellement, la remise tombe si le payeur n'est plus sociétaire. */
export function shouldDropMemberDiscount(status: { found?: boolean; member_discount?: boolean; is_member?: boolean } | null): boolean {
  return !!status?.found && !!status.member_discount && status.is_member === false;
}

/** Métadonnées portées par la session et par l'abonnement Stripe (lues par stripe-webhook). */
export function planMetadata(userId: string, req: PlanCheckoutRequest, quote: PlanQuote): Record<string, string> {
  return {
    type: "plan_subscription",
    user_id: userId,
    plan_code: req.planCode,
    interval: req.interval,
    seats: String(quote.quantity),
    payer_type: req.payer?.type ?? "",
    payer_id: req.payer?.id ?? "",
    member_discount: quote.discountPercent > 0 ? "true" : "false",
  };
}
