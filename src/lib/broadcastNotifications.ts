import { announce } from "@/lib/notifyRpc";

/**
 * Diffusions et publications : les écrans ne choisissent plus les destinataires.
 *
 * Chaque fonction est appelée après l'écriture de la ligne et ne donne que son identifiant. La base
 * vérifie que l'appelant l'a écrite (dans les 15 minutes), qu'il parle pour l'entité quand il prévient
 * ses membres ou ses abonnés, ne prévient que les personnes qui voient l'objet (salon, quête cachée),
 * applique les plafonds et écrit les textes (clés notif.*).
 */

/** Une publication qu'on vient d'écrire (mur d'une personne, guilde, organisation, pod, quête, fil). */
export const notifyFeedPost = (postId: string) => announce("notify_feed_post", { p_post_id: postId });

/** Une nouvelle de quête publiée (pas un brouillon) par son équipe. */
export const notifyQuestUpdate = (updateId: string) => announce("notify_quest_update", { p_update_id: updateId });

/** Une quête qu'on vient de créer : sa guilde et ses abonnés, s'ils la voient. */
export const notifyQuestCreated = (questId: string) => announce("notify_quest_created", { p_quest_id: questId });

/** Une proposition qu'on vient de faire sur une quête. */
export const notifyQuestProposal = (proposalId: string) => announce("notify_quest_proposal", { p_proposal_id: proposalId });

/** Un service qu'on vient de proposer : ses abonnés. */
export const notifyServiceCreated = (serviceId: string) => announce("notify_service_created", { p_service_id: serviceId });

/** Un message qu'on vient d'écrire dans la discussion d'un pod. */
export const notifyPodMessage = (messageId: string) => announce("notify_pod_message", { p_message_id: messageId });

/** Un vote qu'on vient d'enregistrer sur une décision. */
export const notifyDecisionVote = (pollId: string) => announce("notify_decision_vote", { p_poll_id: pollId });
