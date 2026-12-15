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
 * - refund_quest_funding : la personne qui a créé une quête annulée (ou un·e admin de la plateforme) rend ce qui a
 *   réellement été débité, aux financeurs puis le budget de publication, au plus le séquestre, une seule fois.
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
  "not_cancelled",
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
