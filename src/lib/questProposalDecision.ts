/**
 * Accepter une proposition d'aide sur une quête (decide_quest_proposal, supabase/migrations/20270119130000) :
 * décisions de PA du 2026-12-15.
 * - Personne n'accepte sa propre proposition, quel que soit son rôle : l'écran n'offre pas « Accepter » sur la sienne,
 *   et la base refuse de toute façon (quest_proposal.self_accept).
 * - Les crédits demandés se prennent sur le séquestre de la quête : s'il ne les couvre pas, la base refuse
 *   (quest_escrow.credits_insufficient) et la proposition reste en attente.
 */

/** Clé de texte (sous uiQuestProposals) d'un refus connu de la base, ou null pour afficher le message tel quel. */
export function proposalDecisionRefusal(message: string | null | undefined): "selfAcceptRefused" | "escrowInsufficient" | null {
  const text = message ?? "";
  if (text.includes("quest_proposal.self_accept")) return "selfAcceptRefused";
  if (text.includes("quest_escrow.credits_insufficient")) return "escrowInsufficient";
  return null;
}

/** La proposition est-elle celle de la personne connectée ? */
export function isOwnProposal(proposal: { proposer_type?: string | null; proposer_id?: string | null }, userId: string | null | undefined): boolean {
  return Boolean(userId) && (proposal.proposer_type ?? "USER") === "USER" && proposal.proposer_id === userId;
}
