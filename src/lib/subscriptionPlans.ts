/**
 * Plans d'abonnement (décisions de PA du 2026-12-15, migration 20270119240000). La base tient les prix, les limites et
 * les compteurs (`my_plan_usage`, `buy_plan_extra`) ; ce module ne fait que présenter ce qu'elle renvoie. Le prix
 * facturé est recalculé par create-checkout depuis la base : les montants calculés ici ne servent qu'à l'affichage.
 */

export type BillingInterval = "month" | "year";
export type PlanExtraKind = "quest" | "guild" | "course";
export const PLAN_EXTRA_KINDS: readonly PlanExtraKind[] = ["quest", "guild", "course"];

/** L'offre, dans l'ordre d'affichage. TERRITORY_BUILDER s'affiche « Territoire ». */
export const OFFERED_PLAN_CODES = ["FREE", "PRO", "STRUCTURE", "TERRITORY_BUILDER"] as const;
export type OfferedPlanCode = (typeof OFFERED_PLAN_CODES)[number];

export interface PlanRow {
  id: string;
  code: string;
  name: string;
  monthly_price_amount: number | string | null;
  yearly_price_amount: number | string | null;
  monthly_price_currency: string | null;
  price_per_seat: boolean | null;
  min_seats: number | null;
  member_discount_percent: number | string | null;
  is_public: boolean | null;
  free_quests_per_week: number | null;
  max_guilds_created: number | null;
  max_courses: number | null;
  monthly_included_credits: number | null;
  commission_discount_percentage: number | string | null;
  monthly_agent_interactions: number | null;
}

export interface KindUsage {
  used: number;
  limit: number | null;
  extra_available: number;
  cost: number;
}

/** Ce que renvoie `my_plan_usage()`. */
export interface PlanUsage {
  plan: PlanRow;
  source: "free" | "own" | "seat";
  valid_until: string | null;
  billing_interval: BillingInterval | null;
  member_discount: boolean;
  has_stripe_subscription: boolean;
  seat_entity: { type: "company" | "guild"; id: string; name: string | null } | null;
  limits_waived: boolean;
  is_superadmin: boolean;
  grace_days_left: number;
  is_cooperative_member: boolean;
  credits_balance: number;
  week_start: string;
  usage: Record<PlanExtraKind, KindUsage>;
}

/** Une organisation ou guilde que la personne administre (`my_structure_payers`). */
export interface StructurePayer {
  entity_type: "company" | "guild";
  entity_id: string;
  name: string;
  holds_shares: boolean;
  subscription_id: string | null;
  seats: number | null;
  seats_used: number | null;
  billing_interval: BillingInterval | null;
  valid_until: string | null;
  member_discount: boolean | null;
}

export interface KindState {
  /** Créations encore incluses dans le plan (Infinity sans limite). */
  remaining: number;
  /** Plus rien d'inclus et aucun droit déjà acheté : la prochaine création se paie en crédits. */
  reached: boolean;
  cost: number;
}

export function kindState(usage: PlanUsage | null | undefined, kind: PlanExtraKind): KindState {
  const u = usage?.usage?.[kind];
  if (!usage || !u || usage.limits_waived || u.limit === null || u.limit === undefined) {
    return { remaining: Infinity, reached: false, cost: u?.cost ?? 0 };
  }
  const remaining = Math.max(0, u.limit - u.used);
  return { remaining, reached: remaining === 0 && u.extra_available === 0, cost: u.cost };
}

const toNumber = (v: number | string | null | undefined): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export interface PlanPrice {
  /** Prix d'un siège (ou du plan) pour l'intervalle, en euros. */
  unit: number;
  /** Nombre de sièges facturés (1 pour un plan personnel). */
  quantity: number;
  total: number;
  /** Total au prix sociétaire (égal à total sans remise). */
  memberTotal: number;
  discountPercent: number;
}

/** Prix affiché d'un plan payant ; null pour la base gratuite ou un plan sans prix pour l'intervalle. */
export function planPrice(plan: PlanRow, interval: BillingInterval, seats = 1): PlanPrice | null {
  const unit = toNumber(interval === "year" ? plan.yearly_price_amount : plan.monthly_price_amount);
  if (unit === null || unit <= 0) return null;
  const quantity = plan.price_per_seat ? Math.max(seats, plan.min_seats ?? 1) : 1;
  const discountPercent = Math.max(0, Math.min(100, toNumber(plan.member_discount_percent) ?? 0));
  const total = round2(unit * quantity);
  return { unit, quantity, total, memberTotal: round2(total * (1 - discountPercent / 100)), discountPercent };
}

/** Mois offerts par le prix annuel (2 pour 290 € au lieu de 12 × 29 €). */
export function yearlyFreeMonths(plan: PlanRow): number {
  const monthly = toNumber(plan.monthly_price_amount);
  const yearly = toNumber(plan.yearly_price_amount);
  if (!monthly || !yearly) return 0;
  return Math.max(0, Math.round(12 - yearly / monthly));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Le refus de la base quand une création dépasse le plan (`plan_limit_reached`, détail = le genre). */
export function planLimitErrorKind(error: unknown): PlanExtraKind | null {
  const e = error as { message?: string; details?: string } | null;
  if (!e || e.message !== "plan_limit_reached") return null;
  return (PLAN_EXTRA_KINDS as readonly string[]).includes(e.details ?? "") ? (e.details as PlanExtraKind) : "quest";
}

export function isInsufficientCredits(error: unknown): boolean {
  return (error as { message?: string } | null)?.message === "insufficient_credits";
}

/** Clé i18n du nom d'un plan (le nom en base reste la référence pour les anciens plans). */
export function planNameKey(code: string): string | null {
  return (OFFERED_PLAN_CODES as readonly string[]).includes(code) ? `plansOffer.names.${code}` : null;
}

/** Les plans montrés : l'offre, plus l'ancien plan de la personne si elle en a un. */
export function visiblePlans<T extends Pick<PlanRow, "code" | "is_public">>(plans: T[], currentCode: string | null): T[] {
  const order = (code: string) => {
    const i = (OFFERED_PLAN_CODES as readonly string[]).indexOf(code);
    return i === -1 ? OFFERED_PLAN_CODES.length : i;
  };
  return plans
    .filter((p) => p.is_public !== false || p.code === currentCode)
    .sort((a, b) => order(a.code) - order(b.code));
}

export interface PlanFeature { key: string; values?: Record<string, unknown>; highlight?: boolean }

/** Ce qu'apporte chaque plan, lu dans sa ligne (les textes sont dans plansOffer.features). */
export function planFeatures(plan: PlanRow): PlanFeature[] {
  const out: PlanFeature[] = [];
  if (plan.code === "FREE") {
    out.push({ key: "servicesUnlimited" }, { key: "guildsJoinedUnlimited" });
    out.push({ key: "questsPerWeek", values: { count: plan.free_quests_per_week ?? 0 } });
    if (plan.max_guilds_created !== null) out.push({ key: "guildsCreated", values: { count: plan.max_guilds_created } });
    if (plan.max_courses !== null) out.push({ key: "coursesCreated", values: { count: plan.max_courses } });
    out.push({ key: "beyondInCredits" });
    out.push({ key: "creditsPerMonth", values: { count: plan.monthly_included_credits ?? 0 } });
    return out;
  }
  if (plan.code === "STRUCTURE") {
    out.push({ key: "proForEachSeat", highlight: true }, { key: "broadcast" }, { key: "agents" }, { key: "memory" }, { key: "analytics" });
    out.push({ key: "minSeats", values: { count: plan.min_seats ?? 3 } });
    return out;
  }
  out.push({ key: "creditsPerMonth", values: { count: plan.monthly_included_credits ?? 0 }, highlight: true });
  out.push({ key: "questsPerWeek", values: { count: plan.free_quests_per_week ?? 0 } });
  if (plan.max_guilds_created === null && plan.max_courses === null) out.push({ key: "creationsUnlimited" });
  const commission = Number(plan.commission_discount_percentage) || 0;
  if (commission > 0) out.push({ key: "commissionDiscount", values: { percent: commission } });
  if ((plan.monthly_agent_interactions ?? 0) > 0) out.push({ key: "agentInteractions", values: { count: plan.monthly_agent_interactions } });
  if (plan.code === "TERRITORY_BUILDER") out.push({ key: "territoryTools", highlight: true });
  return out;
}
