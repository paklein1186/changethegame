import { supabase } from "@/integrations/supabase/client";

/**
 * Séquestre d'une quête : les écrans ne l'écrivent plus, ils appellent deux fonctions de la base.
 *
 * - fund_quest_escrow : un responsable met en séquestre depuis son propre portefeuille (débit, transaction,
 *   financement et séquestre dans la même transaction) ;
 * - distribute_quest_escrow : un responsable distribue au plus le séquestre lu en base, à des membres de
 *   la quête, qui sont crédités avec leurs transactions.
 *
 * Les deux reçoivent un identifiant de demande tiré une fois par l'écran : un double clic ou un nouvel
 * essai après une coupure rend le résultat déjà écrit au lieu de débiter ou de créditer une seconde fois.
 *
 * Le séquestre en crédits (quests.escrow_credits) a ses deux fonctions sœurs :
 * - fund_quest_credits : tout compte connecté apporte des crédits à une campagne en crédits active de la quête
 *   (débit réel de son solde, transaction, ligne quest_funding, somme levée et séquestre d'un bloc) ;
 * - refund_quest_funding : les responsables d'une quête annulée (ou un·e admin de la plateforme) rendent ce qui a
 *   réellement été débité, aux financeurs et au budget de publication, au prorata quand le séquestre ne couvre plus
 *   tout, une seule fois (20270119230000).
 *
 * À la clôture, le reste du séquestre en crédits attend 30 jours le choix des responsables (quest_escrow_remainder,
 * decide_quest_escrow_remainder) : distribuer aux contributeur·ices, ce qui n'est pas distribué étant rendu au
 * prorata, ou tout rendre. Sans choix, la base le rend d'elle-même à l'échéance.
 */

export type EscrowCurrency = "coins" | "ctg";
export type DistributionCurrency = EscrowCurrency | "both";
export type DistributionMode = "manual" | "equal" | "ocu_pie";

export interface DistributionRecipient {
  user_id: string;
  coins: number;
  ctg: number;
}

export type EscrowResult<T> = { data: T; error: null } | { data: null; error: string };

export interface DistributionDone {
  distribution_id: string;
  already_done: boolean;
  recipients?: number;
}

export interface FundingDone {
  funding_id: string;
  already_done: boolean;
}

/** Les erreurs des deux fonctions s'appellent quest_escrow.<cas> : leur clé de traduction, sinon null. */
export function escrowErrorKey(message: string | null | undefined): string | null {
  const match = /quest_escrow\.([a-z_]+)/.exec(message ?? "");
  return match && ESCROW_ERRORS.has(match[1]) ? `questEscrow.errors.${match[1]}` : null;
}

const ESCROW_ERRORS = new Set([
  "sign_in", "invalid_request", "invalid_amount", "not_lead", "balance_insufficient", "invalid_recipients",
  "duplicate_recipient", "not_member", "escrow_insufficient", "direct_write", "campaign_closed", "not_owner",
  "not_cancelled", "no_remainder", "remainder_decided", "not_closed", "self_recipient",
]);

/** Le message à montrer : traduit quand la base l'a nommé, le message réel sinon. */
export function escrowErrorText(t: (key: string) => string, message: string): string {
  const key = escrowErrorKey(message);
  return key ? t(key) : message;
}

export async function distributeQuestEscrow(args: {
  questId: string;
  mode: DistributionMode;
  currency: DistributionCurrency;
  recipients: DistributionRecipient[];
  requestId: string;
}): Promise<EscrowResult<DistributionDone>> {
  const { data, error } = await supabase.rpc("distribute_quest_escrow" as any, {
    p_quest_id: args.questId,
    p_mode: args.mode,
    p_currency: args.currency,
    p_recipients: args.recipients,
    p_request_id: args.requestId,
  });
  if (error) return { data: null, error: error.message };
  return { data: data as unknown as DistributionDone, error: null };
}

export async function fundQuestEscrow(args: {
  questId: string;
  currency: EscrowCurrency;
  amount: number;
  requestId: string;
}): Promise<EscrowResult<FundingDone>> {
  const { data, error } = await supabase.rpc("fund_quest_escrow" as any, {
    p_quest_id: args.questId,
    p_currency: args.currency,
    p_amount: args.amount,
    p_request_id: args.requestId,
  });
  if (error) return { data: null, error: error.message };
  return { data: data as unknown as FundingDone, error: null };
}

export interface CreditFundingDone {
  funding_id: string;
  already_done: boolean;
  escrow_credits?: number;
  balance?: number;
}

/** Apporter des crédits à une campagne en crédits de la quête : la base débite, inscrit et remplit le séquestre. */
export async function fundQuestCredits(args: {
  questId: string;
  campaignId: string;
  amount: number;
  requestId: string;
}): Promise<EscrowResult<CreditFundingDone>> {
  const { data, error } = await supabase.rpc("fund_quest_credits" as any, {
    p_quest_id: args.questId,
    p_campaign_id: args.campaignId,
    p_amount: args.amount,
    p_request_id: args.requestId,
  });
  if (error) return { data: null, error: error.message };
  return { data: data as unknown as CreditFundingDone, error: null };
}

/** Ce que refund_quest_funding a rendu. */
export interface RefundResult {
  refunded_count: number;
  refunded_total: number;
  creator_refunded: number;
  not_covered: number;
  escrow_left: number;
  already_done: boolean;
}

const toCount = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/** La réponse de la base, lue sans faire confiance à sa forme. */
export function readRefundResult(data: unknown): RefundResult {
  const r = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null | undefined;
  return {
    refunded_count: toCount(r?.refunded_count),
    refunded_total: toCount(r?.refunded_total),
    creator_refunded: toCount(r?.creator_refunded),
    not_covered: toCount(r?.not_covered),
    escrow_left: toCount(r?.escrow_left),
    already_done: r?.already_done === true,
  };
}

/** Les phrases à montrer après un remboursement : clé de traduction (questEscrow.*) et ses paramètres. */
export function refundSummaryLines(r: RefundResult): { key: string; params: Record<string, number> }[] {
  const lines: { key: string; params: Record<string, number> }[] = [];
  if (r.refunded_total > 0) {
    lines.push({ key: "questEscrow.refundFunders", params: { credits: r.refunded_total, count: r.refunded_count } });
  }
  if (r.creator_refunded > 0) lines.push({ key: "questEscrow.refundCreator", params: { credits: r.creator_refunded } });
  if (r.not_covered > 0) lines.push({ key: "questEscrow.refundNotCovered", params: { credits: r.not_covered } });
  if (r.escrow_left > 0) lines.push({ key: "questEscrow.refundEscrowLeft", params: { credits: r.escrow_left } });
  if (lines.length === 0) lines.push({ key: "questEscrow.refundNothing", params: {} });
  return lines;
}

/** Les mêmes phrases, traduites et jointes (description d'un toast). */
export function refundSummaryText(t: (key: string, params: Record<string, number>) => string, r: RefundResult): string {
  return refundSummaryLines(r).map((line) => t(line.key, line.params)).join(" ");
}

/** Rembourser une quête annulée (la base vérifie qui appelle et ce qui a été débité). */
export async function refundQuestFunding(questId: string): Promise<EscrowResult<RefundResult>> {
  const { data, error } = await supabase.rpc("refund_quest_funding" as any, { _quest_id: questId });
  if (error) return { data: null, error: error.message };
  return { data: readRefundResult(data), error: null };
}

// ─── Reste du séquestre à la clôture (20270119230000) ────────────────────────────────────────────────────────────

/** Une personne que la base accepte comme bénéficiaire (règle de distribute_quest_escrow, jamais soi-même). */
export interface RemainderRecipient {
  user_id: string;
  name: string;
  avatar_url: string | null;
}

/** Ce que quest_escrow_remainder rend à l'écran de la quête. */
export interface RemainderState {
  status: "none" | "pending" | "distributed" | "returned" | "auto_returned";
  deadline: string | null;
  escrow_credits: number;
  backed: number;
  unbacked: number;
  coins_escrow: number;
  ctg_escrow: number;
  can_decide: boolean;
  recipients: RemainderRecipient[];
}

const REMAINDER_STATUSES = new Set(["none", "pending", "distributed", "returned", "auto_returned"]);

/** La réponse de la base, lue sans faire confiance à sa forme. */
export function readRemainderState(data: unknown): RemainderState {
  const r = (data ?? {}) as Record<string, unknown>;
  const status = REMAINDER_STATUSES.has(String(r.status)) ? (String(r.status) as RemainderState["status"]) : "none";
  const recipients = Array.isArray(r.recipients) ? r.recipients : [];
  return {
    status,
    deadline: typeof r.deadline === "string" ? r.deadline : null,
    escrow_credits: toCount(r.escrow_credits),
    backed: toCount(r.backed),
    unbacked: toCount(r.unbacked),
    coins_escrow: toCount(r.coins_escrow),
    ctg_escrow: toCount(r.ctg_escrow),
    can_decide: r.can_decide === true,
    recipients: recipients
      .map((x) => (x ?? {}) as Record<string, unknown>)
      .filter((x) => typeof x.user_id === "string")
      .map((x) => ({ user_id: String(x.user_id), name: String(x.name ?? "—"), avatar_url: typeof x.avatar_url === "string" ? x.avatar_url : null })),
  };
}

/** Le reste attend une décision : séquestre non vide et statut « pending ». */
export const remainderOpen = (s: RemainderState) => s.status === "pending" && s.escrow_credits > 0;

/** Jours entiers restant avant l'échéance (0 le jour même ou après). */
export function remainderDaysLeft(deadline: string | null, now: Date = new Date()): number {
  if (!deadline) return 0;
  const ms = new Date(deadline).getTime() - now.getTime();
  return Number.isFinite(ms) && ms > 0 ? Math.ceil(ms / 86_400_000) : 0;
}

/** Répartit `total` crédits entiers à parts égales ; les premiers reçoivent le crédit de reste. */
export function splitEqually(total: number, ids: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  const n = ids.length;
  const t = Math.max(0, Math.floor(total));
  if (n === 0) return out;
  const base = Math.floor(t / n);
  ids.forEach((id, i) => { out[id] = base + (i < t - base * n ? 1 : 0); });
  return out;
}

const WHOLE_CREDITS = /^[0-9]{1,9}$/;

/**
 * Les montants saisis, prêts pour la base : entiers positifs seulement (une case vide vaut 0), leur total, et
 * `invalid` dès qu'une saisie n'est pas un entier positif ou nul.
 */
export function remainderRecipientsPayload(amounts: Record<string, string | number>): {
  recipients: { user_id: string; credits: number }[];
  total: number;
  invalid: boolean;
} {
  let invalid = false;
  const recipients: { user_id: string; credits: number }[] = [];
  for (const [user_id, raw] of Object.entries(amounts)) {
    const text = String(raw ?? "").trim();
    if (text === "") continue;
    if (!WHOLE_CREDITS.test(text)) { invalid = true; continue; }
    const credits = Number(text);
    if (credits > 0) recipients.push({ user_id, credits });
  }
  return { recipients, total: recipients.reduce((sum, r) => sum + r.credits, 0), invalid };
}

/** Ce que decide_quest_escrow_remainder a fait. */
export interface RemainderDecision extends RefundResult {
  distributed: number;
  recipients: number;
}

export function readRemainderDecision(data: unknown): RemainderDecision {
  const r = (data ?? {}) as Record<string, unknown>;
  return { ...readRefundResult(data), distributed: toCount(r.distributed), recipients: toCount(r.recipients) };
}

/** Les phrases à montrer après la décision : la distribution, puis le remboursement. */
export function remainderSummaryLines(r: RemainderDecision): { key: string; params: Record<string, number> }[] {
  const lines: { key: string; params: Record<string, number> }[] = [];
  if (r.distributed > 0) lines.push({ key: "questEscrow.remainder.distributedLine", params: { credits: r.distributed, count: r.recipients } });
  const refund = refundSummaryLines(r).filter((l) => !(l.key === "questEscrow.refundNothing" && lines.length > 0));
  return [...lines, ...refund];
}

/** Distribuer (puis rendre le reste) ou tout rendre. La base vérifie qui décide, les bénéficiaires et les montants. */
export async function decideEscrowRemainder(args: {
  questId: string;
  choice: "return" | "distribute";
  recipients: { user_id: string; credits: number }[];
  requestId: string;
}): Promise<EscrowResult<RemainderDecision>> {
  const { data, error } = await supabase.rpc("decide_quest_escrow_remainder" as any, {
    p_quest_id: args.questId,
    p_choice: args.choice,
    p_recipients: args.choice === "distribute" ? args.recipients : null,
    p_request_id: args.requestId,
  });
  if (error) return { data: null, error: error.message };
  return { data: readRemainderDecision(data), error: null };
}

/** L'état du reste du séquestre d'une quête (responsables et admins de la plateforme). */
export async function fetchRemainderState(questId: string): Promise<EscrowResult<RemainderState>> {
  const { data, error } = await supabase.rpc("quest_escrow_remainder" as any, { p_quest_id: questId });
  if (error) return { data: null, error: error.message };
  return { data: readRemainderState(data), error: null };
}
