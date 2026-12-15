// ─── Commission de la plateforme : lecture du calcul du serveur ──────────────────────────────
// Seule la base calcule la commission (platform_commission, réglages superadmin dans
// platform_commission_settings) : les paiements l'appliquent, l'écran affiche la même réponse
// (my_platform_commission pour la personne connectée, simulate_platform_commission pour le
// simulateur des admins). Ce fichier ne contient aucun taux : il lit, vérifie et met en forme.

export type CommissionMode = "flat" | "palier" | "tranches";
export type DiscountStacking = "cumul" | "best";

export const COMMISSION_MODES: CommissionMode[] = ["flat", "palier", "tranches"];
export const DISCOUNT_STACKINGS: DiscountStacking[] = ["cumul", "best"];

/** Palier du barème commission_rules (montants en euros). */
export interface CommissionRule {
  id: string;
  min_amount: number;
  max_amount: number | null;
  commission_percentage: number;
  description: string | null;
  is_active: boolean;
  sort_order: number;
}

/** Une ligne de platform_commission_settings. */
export interface CommissionSettings {
  commission_mode: CommissionMode;
  flat_percent: number;
  apply_plan_discount: boolean;
  member_discount_percent: number;
  discount_stacking: DiscountStacking;
  floor_percent: number;
}

/** Les valeurs par défaut de la table : 10 % sur tout, comme avant le calcul serveur. */
export const DEFAULT_COMMISSION_SETTINGS: CommissionSettings = {
  commission_mode: "flat",
  flat_percent: 10,
  apply_plan_discount: false,
  member_discount_percent: 0,
  discount_stacking: "cumul",
  floor_percent: 1,
};

export interface CommissionTranche {
  minAmount: number;
  maxAmount: number | null;
  rate: number;
  partCents: number;
  commissionCents: number;
}

export interface CommissionResult {
  /** Taux appliqué en % (10 = 10 %). */
  rate: number;
  /** Commission en centimes. */
  feeCents: number;
  mode: CommissionMode;
  amountCents: number;
  baseRate: number;
  planDiscountPercent: number;
  memberDiscountPercent: number;
  floorPercent: number;
  floorApplied: boolean;
  tier: { minAmount: number; maxAmount: number | null; rate: number } | null;
  tranches: CommissionTranche[];
}

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const isMode = (v: unknown): v is CommissionMode => COMMISSION_MODES.includes(v as CommissionMode);

/** Lit la réponse jsonb de platform_commission / my_platform_commission / simulate_platform_commission. */
export function parseCommission(raw: unknown): CommissionResult | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const rate = num(obj.rate);
  const feeCents = num(obj.fee_cents);
  if (rate === null || feeCents === null || !Number.isInteger(feeCents) || feeCents < 0) return null;
  const d = (obj.details && typeof obj.details === "object" ? obj.details : {}) as Record<string, unknown>;
  const tierRaw = d.tier && typeof d.tier === "object" ? d.tier as Record<string, unknown> : null;
  const tranchesRaw = Array.isArray(d.tranches) ? d.tranches as Record<string, unknown>[] : [];
  return {
    rate,
    feeCents,
    mode: isMode(d.mode) ? d.mode : "flat",
    amountCents: num(d.amount_cents) ?? 0,
    baseRate: num(d.base_rate) ?? rate,
    planDiscountPercent: num(d.plan_discount_percent) ?? 0,
    memberDiscountPercent: num(d.member_discount_percent) ?? 0,
    floorPercent: num(d.floor_percent) ?? 0,
    floorApplied: d.floor_applied === true,
    tier: tierRaw
      ? { minAmount: num(tierRaw.min_amount) ?? 0, maxAmount: num(tierRaw.max_amount), rate: num(tierRaw.rate) ?? 0 }
      : null,
    tranches: tranchesRaw.map((t) => ({
      minAmount: num(t.min_amount) ?? 0,
      maxAmount: num(t.max_amount),
      rate: num(t.rate) ?? 0,
      partCents: num(t.part_cents) ?? 0,
      commissionCents: num(t.commission_cents) ?? 0,
    })),
  };
}

/** Lit une ligne de platform_commission_settings (numeric arrive parfois en texte). */
export function parseCommissionSettings(raw: unknown): CommissionSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_COMMISSION_SETTINGS;
  return {
    commission_mode: isMode(r.commission_mode) ? r.commission_mode : d.commission_mode,
    flat_percent: num(r.flat_percent) ?? d.flat_percent,
    apply_plan_discount: typeof r.apply_plan_discount === "boolean" ? r.apply_plan_discount : d.apply_plan_discount,
    member_discount_percent: num(r.member_discount_percent) ?? d.member_discount_percent,
    discount_stacking: DISCOUNT_STACKINGS.includes(r.discount_stacking as DiscountStacking)
      ? r.discount_stacking as DiscountStacking : d.discount_stacking,
    floor_percent: num(r.floor_percent) ?? d.floor_percent,
  };
}

/** Pourcentage valable pour le réglage (0 à 100) ; null sinon. */
export function validPercent(value: string | number): number | null {
  if (typeof value === "string" && value.trim() === "") return null;
  const n = Number(typeof value === "string" ? value.replace(",", ".") : value);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n : null;
}

/** Euros → centimes, arrondis comme dans les fonctions de paiement. */
export const toCents = (euros: number) => Math.round((Number(euros) || 0) * 100);

/** Commission et versement en euros, à partir du calcul du serveur. */
export function commissionSplit(amountEuros: number, result: CommissionResult | null) {
  const amountCents = toCents(amountEuros);
  if (!result) return null;
  return {
    rate: result.rate,
    commission: result.feeCents / 100,
    payout: (amountCents - result.feeCents) / 100,
  };
}

/** Taux lisible : 10 → « 10 », 6.1 → « 6,1 » (fr) ; au plus deux décimales. */
export function formatRate(rate: number, locale = "fr"): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(rate);
}

/** Le réglage tel qu'on le tape à l'écran (pourcentages en texte). */
export type CommissionDraft = {
  commission_mode: CommissionMode;
  flat_percent: string;
  apply_plan_discount: boolean;
  member_discount_percent: string;
  discount_stacking: DiscountStacking;
  floor_percent: string;
};

export const settingsToDraft = (s: CommissionSettings): CommissionDraft => ({
  commission_mode: s.commission_mode,
  flat_percent: String(s.flat_percent),
  apply_plan_discount: s.apply_plan_discount,
  member_discount_percent: String(s.member_discount_percent),
  discount_stacking: s.discount_stacking,
  floor_percent: String(s.floor_percent),
});

/** Brouillon → réglage, ou null si un pourcentage n'est pas un nombre de 0 à 100. */
export function draftToSettings(d: CommissionDraft): CommissionSettings | null {
  const flat = validPercent(d.flat_percent);
  const member = validPercent(d.member_discount_percent);
  const floor = validPercent(d.floor_percent);
  if (flat === null || member === null || floor === null) return null;
  return {
    commission_mode: d.commission_mode,
    flat_percent: flat,
    apply_plan_discount: d.apply_plan_discount,
    member_discount_percent: member,
    discount_stacking: d.discount_stacking,
    floor_percent: floor,
  };
}
