import type { NotificationPreferencesRow } from "@/hooks/useNotificationPreferences";

/**
 * Réglages des notifications par thème (lot 4 de l'audit du 11/12) : chaque thème a ses lignes « dans
 * l'application » et, quand une préférence existe, un e-mail immédiat ; sinon ses nouvelles partent dans la
 * synthèse. Les alertes de la plateforme (inscriptions, bugs, paiements, abus, erreurs) vivent dans le super admin.
 * Aucune nouvelle colonne : chaque ligne règle une préférence qui existait déjà.
 */
type PrefKey = keyof NotificationPreferencesRow;

export type NotificationRow = { key: PrefKey; labelKey: string; managersOnly?: boolean };
export type NotificationTheme = {
  id: string; rows: NotificationRow[]; emailKey?: PrefKey;
  /** Quand l'e-mail n'est pas « tout de suite » (pistes : regroupées, au plus une fois par jour). */
  emailHintKey?: string;
};

export const NOTIFICATION_THEMES: NotificationTheme[] = [
  {
    id: "bookings",
    emailKey: "instant_email_for_bookings",
    rows: [
      { key: "notify_booking_status_changes", labelKey: "bookingStatus" },
      { key: "notify_bookings_and_cancellations", labelKey: "bookingsReceived", managersOnly: true },
    ],
  },
  {
    id: "invitations",
    emailKey: "instant_email_for_invites",
    rows: [
      { key: "notify_invitations_to_units", labelKey: "invitations" },
      { key: "notify_new_join_requests_guilds", labelKey: "joinRequestsGuilds", managersOnly: true },
      { key: "notify_new_join_requests_pods", labelKey: "joinRequestsPods", managersOnly: true },
      { key: "notify_new_partnership_requests", labelKey: "partnershipRequests", managersOnly: true },
    ],
  },
  {
    // Pistes repérées par le moteur (décision de PA, 2026-12-13) : les deux côtés sont prévenus, regroupé.
    id: "opportunities",
    emailKey: "email_opportunity_matches",
    emailHintKey: "dailyAtMost",
    rows: [{ key: "notify_opportunity_matches", labelKey: "opportunityMatches" }],
  },
  {
    id: "quests",
    rows: [
      { key: "notify_quest_updates_from_followed", labelKey: "questUpdatesFollowed" },
      { key: "notify_quest_updates_and_comments", labelKey: "questUpdatesMine", managersOnly: true },
      { key: "notify_co_host_changes", labelKey: "coHosts", managersOnly: true },
      { key: "notify_events_and_courses", labelKey: "eventsCourses", managersOnly: true },
    ],
  },
  {
    id: "messages",
    emailKey: "notify_direct_messages_email",
    rows: [
      { key: "notify_direct_messages_in_app", labelKey: "directMessages" },
      { key: "notify_mentions", labelKey: "mentions" },
      { key: "notify_comments_and_upvotes", labelKey: "comments" },
    ],
  },
  {
    id: "guilds",
    rows: [
      { key: "notify_new_members_in_my_units", labelKey: "newMembers" },
      { key: "notify_entity_updates_from_followed", labelKey: "entityUpdates" },
      { key: "notify_ai_flagged_content", labelKey: "moderation", managersOnly: true },
    ],
  },
  {
    id: "follows",
    rows: [
      { key: "notify_follower_activity", labelKey: "followers" },
      { key: "notify_new_posts_from_followed", labelKey: "followedPosts" },
      { key: "notify_new_quests_from_followed", labelKey: "followedQuests" },
      { key: "notify_new_events_from_followed", labelKey: "followedEvents" },
      { key: "notify_new_services_from_followed", labelKey: "followedServices" },
      { key: "notify_new_courses_from_followed", labelKey: "followedCourses" },
      { key: "notify_xp_and_achievements", labelKey: "xp" },
    ],
  },
];

/** Alertes de la plateforme : réglées dans le super admin (Notifications et e-mails › Mes alertes). */
export const PLATFORM_ALERT_KEYS: { key: PrefKey; labelKey: string }[] = [
  { key: "notify_new_user_registrations", labelKey: "newUsers" },
  { key: "notify_new_bug_reports", labelKey: "bugs" },
  { key: "notify_abuse_reports", labelKey: "abuse" },
  { key: "notify_payments_and_shares", labelKey: "payments" },
  { key: "notify_system_errors", labelKey: "errors" },
];

/** Thèmes montrés à une personne : les lignes des responsables seulement si elle gère une guilde, un pod ou une organisation. */
export function themesFor(isManager: boolean): NotificationTheme[] {
  return NOTIFICATION_THEMES
    .map((th) => ({ ...th, rows: th.rows.filter((r) => isManager || !r.managersOnly) }))
    .filter((th) => th.rows.length > 0);
}
