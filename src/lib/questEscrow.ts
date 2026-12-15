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
  "duplicate_recipient", "not_member", "escrow_insufficient", "direct_write",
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
