import { announce } from "@/lib/notifyRpc";

/**
 * Notifications d'adhésions, rôles, invitations, candidatures, partenariats et abonnés : les écrans ne les rédigent plus.
 *
 * Chaque fonction est appelée après l'écriture de l'action (candidature, décision, ajout, rôle,
 * badge) et nomme seulement ce qui a changé : la base vérifie que l'appelant en a le droit
 * (candidat, admin ou hôte, membre pour inviter), lit le rôle ou le badge dans ses lignes, choisit
 * les destinataires et écrit les textes (clés notif.* traduites à l'affichage).
 */
export type UnitType = "guild" | "company" | "pod" | "quest";

/** Une candidature qu'on vient de déposer : les admins (hôtes pour un pod) sont prévenus. */
export const notifyJoinRequest = (entityType: UnitType, entityId: string) =>
  announce("notify_join_request", { p_entity_type: entityType, p_entity_id: entityId });

/** Une candidature qu'on vient d'accepter ou de refuser (après l'ajout du membre s'il y a lieu). */
export const notifyApplicationDecision = (entityType: UnitType, applicationId: string) =>
  announce("notify_application_decision", { p_entity_type: entityType, p_application_id: applicationId });

/** Une invitation (ou un ajout par un admin) : texte, nom et lien viennent de la base. */
export const notifyUnitInvite = (entityType: UnitType, entityId: string, userId: string) =>
  announce("notify_unit_invite", { p_entity_type: entityType, p_entity_id: entityId, p_user_id: userId });

/** Un rôle qu'on vient de changer (admin/membre, hôte de pod) : la base lit le nouveau rôle. */
export const notifyRoleChanged = (entityType: UnitType, entityId: string, userId: string) =>
  announce("notify_role_changed", { p_entity_type: entityType, p_entity_id: entityId, p_user_id: userId });

/** Un badge qu'on vient d'attribuer. */
export const notifyRoleAssigned = (roleId: string, userId: string) =>
  announce("notify_role_assigned", { p_role_id: roleId, p_user_id: userId });

/** Un partenariat qu'on vient d'accepter : les admins de l'entité qui l'avait demandé sont prévenus. */
export const notifyPartnershipAccepted = (partnershipId: string) =>
  announce("notify_partnership_accepted", { p_partnership_id: partnershipId });

/** Un abonnement qu'on vient de prendre à une personne (une annonce par mois et par abonné). */
export const notifyNewFollower = (targetUserId: string) =>
  announce("notify_new_follower", { p_target_user_id: targetUserId });
