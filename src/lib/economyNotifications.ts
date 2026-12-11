import { announce } from "@/lib/notifyRpc";

/**
 * Notifications d'économie et de contrats des quêtes : les écrans ne les rédigent plus.
 *
 * Chaque fonction est appelée après l'écriture de la ligne (contribution, financement, distribution,
 * sortie, contrat, refus, avenant) et ne donne que son identifiant : la base vérifie que l'appelant
 * l'a écrite ou peut la décider, prend les montants dans ses propres lignes (une distribution
 * n'annonce que ce qui est réellement inscrit au nom de chacun) et écrit les textes (clés notif.*).
 */

/** Une contribution qu'un responsable vient d'enregistrer au nom d'une autre personne. */
export const notifyContributionLogged = (logId: string) =>
  announce("notify_contribution_logged", { p_log_id: logId });

/** Un financement en crédits qu'on vient de payer : la personne qui a créé la quête est prévenue. */
export const notifyQuestFunded = (fundingId: string) => announce("notify_quest_funded", { p_funding_id: fundingId });

/** Une distribution qu'on vient d'enregistrer : chaque bénéficiaire réellement crédité est prévenu. */
export const notifyQuestDistribution = (distributionId: string) =>
  announce("notify_quest_distribution", { p_distribution_id: distributionId });

/** Une sortie de quête qu'on vient d'ouvrir. */
export const notifyContributorExit = (exitId: string) => announce("notify_contributor_exit", { p_exit_id: exitId });

/** Un contrat en attente de signatures : ses signataires sont prévenus (une fois). */
export const notifyContractSignatories = (contractId: string) =>
  announce("notify_contract_signatories", { p_contract_id: contractId });

/** Un refus de signature qu'on vient d'enregistrer. */
export const notifyContractDeclined = (contractId: string) =>
  announce("notify_contract_declined", { p_contract_id: contractId });

/** Un avenant qu'on vient de proposer : les autres signataires sont prévenus. */
export const notifyAmendmentProposed = (amendmentId: string) =>
  announce("notify_amendment_proposed", { p_amendment_id: amendmentId });
