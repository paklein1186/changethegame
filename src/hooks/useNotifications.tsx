import { JOURNEYS_HREF } from "@/lib/journeys";
import { useTranslation } from "react-i18next";
import { notifText, localizeNotification } from "@/lib/notificationText";
import { createContext, useContext, useState, useCallback, useRef, useEffect, type ReactNode } from "react";
import type { Notification } from "@/types";
import { NotificationType } from "@/types/enums";
import { supabase } from "@/integrations/supabase/client";
import { notifyEntityFollowersAndMembers } from "@/lib/notifyEntityActivity";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";

// ─── Notification Preferences ───────────────────────────────

export interface NotificationPreferences {
  notifyOnQuestUpdates: boolean;
  notifyOnComments: boolean;
  notifyOnBookings: boolean;
  notifyOnPodMessages: boolean;
  notifyOnGuildActivity: boolean;
  notifyOnFollowerActivity: boolean;
  notifyOnXpAndAchievements: boolean;
  notificationFrequency: "INSTANT" | "DAILY" | "WEEKLY" | "NEVER";
  pushEnabled: boolean;
}

const DEFAULT_PREFS: NotificationPreferences = {
  notifyOnQuestUpdates: true,
  notifyOnComments: true,
  notifyOnBookings: true,
  notifyOnPodMessages: true,
  notifyOnGuildActivity: true,
  notifyOnFollowerActivity: true,
  notifyOnXpAndAchievements: true,
  notificationFrequency: "INSTANT",
  pushEnabled: false,
};

export async function requestPushPermission(): Promise<boolean> {
  if (!("Notification" in window)) return false;
  if (Notification.permission === "granted") return true;
  if (Notification.permission === "denied") return false;
  const result = await Notification.requestPermission();
  return result === "granted";
}

export function getPushPermissionState(): NotificationPermission | "unsupported" {
  if (!("Notification" in window)) return "unsupported";
  return Notification.permission;
}

// ─── Deep-link helpers ──────────────────────────────────────

export function linkForNotification(n: Notification): string {
  if (n.deepLinkUrl) return n.deepLinkUrl;
  const data = (n.data || {}) as Record<string, unknown>;

  // Type-specific routing
  switch (n.type) {
    case NotificationType.COMMENT:
    case NotificationType.UPVOTE:
    case NotificationType.QUEST_COMMENT:
    case NotificationType.QUEST_UPVOTE: {
      const targetType = (data.targetType as string) || n.relatedEntityType;
      const targetId = (data.targetId as string) || n.relatedEntityId;
      if (targetType && targetId) return buildNotifDeepLink(targetType, targetId);
      return "/";
    }
    case NotificationType.QUEST_UPDATE:
    case NotificationType.QUEST_CREATED:
    case NotificationType.QUEST_UPDATED:
    case NotificationType.QUEST_COMPLETED:
    case NotificationType.QUEST_PROPOSAL_SUBMITTED:
    case NotificationType.QUEST_PROPOSAL_ACCEPTED:
    case NotificationType.QUEST_PROPOSAL_REJECTED:
    case NotificationType.QUEST_FUNDED_CREDITS:
    case NotificationType.QUEST_FUNDED_FIAT:
    case NotificationType.USER_QUEST_UPDATE_FROM_FOLLOWED:
    case NotificationType.SYSTEM_NEW_PUBLIC_QUEST:
      return `/quests/${(data.questId as string) || n.relatedEntityId || ""}`;
    case NotificationType.INVITE:
    case NotificationType.GUILD_MEMBER_ADDED:
    case NotificationType.GUILD_ROLE_CHANGED:
    case NotificationType.GUILD_QUEST_CREATED:
      return data.guildId ? `/guilds/${data.guildId as string}` : (n.relatedEntityId ? buildNotifDeepLink(n.relatedEntityType || "GUILD", n.relatedEntityId) : "/");
    case NotificationType.UNIT_NEW_GUILD_JOIN_REQUEST:
      return n.relatedEntityId ? `/guilds/${n.relatedEntityId}/settings?tab=applications` : "/";
    // Anciennes notifications de pods (masqués depuis le 2026-12-15) : `/pods/…` mène à la quête du pod ou à Mon espace.
    case NotificationType.POD_CREATED:
    case NotificationType.POD_MESSAGE:
      return `/pods/${(data.podId as string) || n.relatedEntityId || ""}`;
    case NotificationType.UNIT_NEW_POD_JOIN_REQUEST:
      return n.relatedEntityId ? `/pods/${n.relatedEntityId}/settings?tab=applications` : "/";
    case NotificationType.BOOKING:
    case NotificationType.BOOKING_REQUESTED:
    case NotificationType.BOOKING_CONFIRMED:
    case NotificationType.BOOKING_CANCELLED:
    case NotificationType.BOOKING_UPDATED:
    case NotificationType.BOOKING_REQUIRES_PAYMENT:
    case NotificationType.USER_BOOKING_STATUS_CHANGED:
    case NotificationType.UNIT_BOOKING_REQUEST:
    case NotificationType.UNIT_BOOKING_CONFIRMED:
    case NotificationType.UNIT_BOOKING_CANCELLED:
      return data.bookingId ? `/bookings/${data.bookingId as string}` : (n.relatedEntityId ? `/bookings/${n.relatedEntityId}` : "/work");
    case NotificationType.FOLLOWER_NEW:
      return `/users/${(data.followerId as string) || n.relatedEntityId || ""}`;
    case NotificationType.FOLLOWER_ACTIVITY:
      return n.relatedEntityId ? buildNotifDeepLink(n.relatedEntityType || "USER", n.relatedEntityId) : "/network";
    case NotificationType.XP_GAINED:
      return "/me";
    case NotificationType.ACHIEVEMENT_UNLOCKED:
      return n.relatedEntityId ? buildNotifDeepLink(n.relatedEntityType || "ACHIEVEMENT", n.relatedEntityId) : JOURNEYS_HREF;
    case NotificationType.UNIT_PARTNERSHIP_REQUEST:
    case NotificationType.UNIT_PARTNERSHIP_ACCEPTED:
      return n.relatedEntityId ? buildNotifDeepLink(n.relatedEntityType || "GUILD", n.relatedEntityId) : "/work";
    case NotificationType.UNIT_NEW_QUEST_CREATED_UNDER_UNIT:
    case NotificationType.UNIT_NEW_QUEST_UPDATE:
    case NotificationType.UNIT_NEW_COMMENT_ON_QUEST:
      return `/quests/${(data.questId as string) || n.relatedEntityId || ""}`;
    case NotificationType.UNIT_EVENT_CREATED:
      return `/events/${(data.eventId as string) || n.relatedEntityId || ""}`;
    case NotificationType.UNIT_COURSE_CREATED:
      return `/courses/${(data.courseId as string) || n.relatedEntityId || ""}`;
    case NotificationType.USER_INVITED_TO_UNIT:
      return n.relatedEntityId ? buildNotifDeepLink(n.relatedEntityType || "GUILD", n.relatedEntityId) : "/work";
    case NotificationType.SYSTEM_NEW_USER:
      return n.relatedEntityId ? `/users/${n.relatedEntityId}` : "/admin";
    case NotificationType.SYSTEM_BUG_REPORT:
      return "/admin/content/reports";
    case NotificationType.SYSTEM_ABUSE_REPORT:
      return "/admin/content/reports";
    case NotificationType.SYSTEM_SHARE_PURCHASE:
    case NotificationType.SYSTEM_PAYMENT_FAILED:
    case NotificationType.USER_SHARE_PURCHASE_CONFIRMED:
      return "/admin/economy/payments";
    case NotificationType.FOLLOWED_USER_NEW_POST:
    case NotificationType.FOLLOWED_ENTITY_NEW_POST:
      return n.relatedEntityId ? `/` : "/feed";
    case NotificationType.FOLLOWED_ENTITY_NEW_EVENT:
      return n.relatedEntityId ? `/events/${n.relatedEntityId}` : "/explore";
    case NotificationType.FOLLOWED_ENTITY_NEW_SERVICE:
      return n.relatedEntityId ? `/services/${n.relatedEntityId}` : "/explore";
    case NotificationType.FOLLOWED_ENTITY_NEW_COURSE:
      return n.relatedEntityId ? `/courses/${n.relatedEntityId}` : "/explore";
    case NotificationType.FOLLOWED_ENTITY_NEW_QUEST:
      return n.relatedEntityId ? `/quests/${n.relatedEntityId}` : "/explore";
    case NotificationType.FOLLOWED_ENTITY_UPDATE:
      return n.relatedEntityId ? buildNotifDeepLink(n.relatedEntityType || "GUILD", n.relatedEntityId) : "/network";
    case NotificationType.FOLLOWED_ENTITY_NEW_MEMBER:
      return n.relatedEntityId ? buildNotifDeepLink(n.relatedEntityType || "GUILD", n.relatedEntityId) : "/network";
    case NotificationType.DIRECT_MESSAGE_RECEIVED:
      return n.relatedEntityId ? `/inbox` : "/inbox";
    default: {
      // Handle milestone_completed and other non-enum types
      const typeStr = n.type as string;
      if (typeStr === "milestone_completed") return JOURNEYS_HREF;
      break;
    }
  }

  // Universal fallback: use related_entity_type + related_entity_id
  if (n.relatedEntityType && n.relatedEntityId) {
    return buildNotifDeepLink(n.relatedEntityType, n.relatedEntityId);
  }

  return "/notifications";
}

// ─── Store interface ────────────────────────────────────────

interface NotificationStore {
  notifications: Notification[];
  unreadCount: number;
  markAsRead: (id: string) => void;
  markAllAsRead: () => void;
  preferences: NotificationPreferences;
  updatePreferences: (prefs: Partial<NotificationPreferences>) => void;
  notifyDecisionCreated: (params: { entityType: string; entityId: string; entityName: string; question: string; creatorUserId: string; decisionId?: string }) => void;
  notifyRitualCreated: (params: { entityType: string; entityId: string; entityName: string; ritualTitle: string; creatorUserId: string }) => void;
}

const NotificationContext = createContext<NotificationStore>(null!);

// ─── Helper: Build deep link for entity ─────────────────────

function buildNotifDeepLink(targetType: string, targetId: string): string {
  switch (targetType) {
    case "QUEST": return `/quests/${targetId}`;
    case "QUEST_UPDATE": return `/quests/${targetId}`;
    case "SERVICE": return `/services/${targetId}`;
    case "GUILD": return `/guilds/${targetId}`;
    case "POD": return `/pods/${targetId}`;
    case "COMPANY": return `/companies/${targetId}`;
    case "COURSE": return `/courses/${targetId}`;
    case "USER": return `/users/${targetId}`;
    case "GUILD_EVENT": return `/events/${targetId}`;
    case "BOOKING": return `/bookings/${targetId}`;
    case "ACHIEVEMENT": return JOURNEYS_HREF;
    case "milestone": return JOURNEYS_HREF;
    case "TERRITORY": return `/territories/${targetId}`;
    case "FEED_POST": return `/feed?post=${targetId}`;
    case "COMMENT": return `/notifications`; // comments don't have standalone pages
    default: return `/notifications`;
  }
}

// ─── Helper: Strip mention tokens for readable snippet ──────

function stripMentionTokens(content: string): string {
  return content.replace(/@\[[^\]]+\]\([^)]+\)/g, (m) => {
    const name = m.match(/@\[([^\]]+)\]/)?.[1] ?? "";
    return `@${name}`;
  });
}

// ─── Helper: Map localStorage prefs to/from DB prefs ────────

function mapLocalToDb(local: NotificationPreferences): Record<string, unknown> {
  return {
    notify_quest_updates_and_comments: local.notifyOnQuestUpdates,
    notify_comments_and_upvotes: local.notifyOnComments,
    notify_booking_status_changes: local.notifyOnBookings,
    notify_follower_activity: local.notifyOnFollowerActivity,
    notify_xp_and_achievements: local.notifyOnXpAndAchievements,
    notify_guild_activity: local.notifyOnGuildActivity,
    notify_pod_messages: local.notifyOnPodMessages,
    notification_frequency: local.notificationFrequency,
    push_enabled: local.pushEnabled,
  };
}

function mapDbToLocal(row: Record<string, unknown>): Partial<NotificationPreferences> {
  return {
    notifyOnQuestUpdates: row.notify_quest_updates_and_comments as boolean ?? true,
    notifyOnComments: row.notify_comments_and_upvotes as boolean ?? true,
    notifyOnBookings: row.notify_booking_status_changes as boolean ?? true,
    notifyOnFollowerActivity: row.notify_follower_activity as boolean ?? true,
    notifyOnXpAndAchievements: row.notify_xp_and_achievements as boolean ?? true,
    notifyOnGuildActivity: row.notify_guild_activity as boolean ?? true,
    notifyOnPodMessages: row.notify_pod_messages as boolean ?? true,
    notificationFrequency: (row.notification_frequency as any) ?? "INSTANT",
    pushEnabled: row.push_enabled as boolean ?? false,
  };
}

// ─── Provider ───────────────────────────────────────────────

export function NotificationProvider({ children, currentUserId }: { children: ReactNode; currentUserId: string }) {
  const { session } = useAuth();
  const userId = session?.user?.id || currentUserId;
  const qc = useQueryClient();
  const { i18n: i18nInstance } = useTranslation();
  const language = i18nInstance.language;

  const { data: dbNotifications = [] } = useQuery({
    queryKey: ["notifications", userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data } = await supabase
        .from("notifications")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(100);
      return (data ?? []).map((n) => ({
        id: n.id,
        userId: n.user_id,
        type: n.type as NotificationType,
        title: n.title,
        body: n.body ?? "",
        relatedEntityType: n.related_entity_type ?? undefined,
        relatedEntityId: n.related_entity_id ?? undefined,
        deepLinkUrl: n.deep_link_url ?? "",
        isRead: n.is_read,
        createdAt: n.created_at,
        data: n.data as Record<string, unknown> | undefined,
      })) as Notification[];
    },
    // Traduites dans la langue de la personne qui lit, pas de celle qui a agi (src/lib/notificationText.ts).
    select: (rows) => rows.map((n) => localizeNotification(n, language)),
    refetchInterval: 60000,
  });

  // ── Realtime subscription for instant notification updates ──
  useEffect(() => {
    if (!userId) return;

    const channel = supabase
      .channel(`notifications:${userId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` },
        () => {
          qc.invalidateQueries({ queryKey: ["notifications", userId] });
        }
      )
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [userId, qc]);

  // ── Load preferences from DB, fall back to localStorage ──
  const { data: dbPrefsRow } = useQuery({
    queryKey: ["notification-preferences-sync", userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data } = await supabase
        .from("notification_preferences")
        .select("*")
        .eq("user_id", userId)
        .maybeSingle();
      return data;
    },
    staleTime: 60_000,
  });

  const [preferences, setPreferences] = useState<NotificationPreferences>(() => {
    try {
      const saved = localStorage.getItem(`notif_prefs_${userId}`);
      return saved ? { ...DEFAULT_PREFS, ...JSON.parse(saved) } : DEFAULT_PREFS;
    } catch { return DEFAULT_PREFS; }
  });

  // Sync DB prefs into local state when loaded
  useEffect(() => {
    if (dbPrefsRow) {
      setPreferences((prev) => ({ ...prev, ...mapDbToLocal(dbPrefsRow as any) }));
    }
  }, [dbPrefsRow]);

  const prefsRef = useRef(preferences);
  prefsRef.current = preferences;

  const updatePreferences = useCallback((partial: Partial<NotificationPreferences>) => {
    setPreferences((prev) => {
      const next = { ...prev, ...partial };
      localStorage.setItem(`notif_prefs_${userId}`, JSON.stringify(next));
      prefsRef.current = next;

      // Sync to DB (fire-and-forget)
      if (userId) {
        supabase
          .from("notification_preferences")
          .update(mapLocalToDb(next) as any)
          .eq("user_id", userId)
          .then(() => {});
      }

      return next;
    });
  }, [userId]);

  const unreadCount = dbNotifications.filter((n) => !n.isRead).length;

  const markAsRead = useCallback(async (id: string) => {
    // Optimistic update
    qc.setQueryData(["notifications", userId], (old: Notification[] | undefined) =>
      (old ?? []).map((n) => (n.id === id ? { ...n, isRead: true } : n))
    );
    const { error } = await supabase
      .from("notifications")
      .update({ is_read: true })
      .eq("id", id)
      .eq("user_id", userId);
    if (error) console.error("[Notifications] markAsRead failed:", error.message);
    qc.invalidateQueries({ queryKey: ["notifications", userId] });
  }, [userId, qc]);

  const markAllAsRead = useCallback(async () => {
    // Optimistic update
    qc.setQueryData(["notifications", userId], (old: Notification[] | undefined) =>
      (old ?? []).map((n) => ({ ...n, isRead: true }))
    );
    const { error } = await supabase
      .from("notifications")
      .update({ is_read: true })
      .eq("user_id", userId)
      .eq("is_read", false);
    if (error) console.error("[Notifications] markAllAsRead failed:", error.message);
    qc.invalidateQueries({ queryKey: ["notifications", userId] });
  }, [userId, qc]);

  // Les notifications d'autres personnes (nouvelles de quête, quêtes créées, messages de pod,
  // publications) sont annoncées par la base : src/lib/broadcastNotifications.ts.

  // ── Trigger: Decision created — notify entity members + followers via bulk insert ──

  const notifyDecisionCreated = useCallback(async ({ entityType, entityId, entityName, question, creatorUserId, decisionId }: { entityType: string; entityId: string; entityName: string; question: string; creatorUserId: string; decisionId?: string }) => {
    try {
      const dId = decisionId || entityId;
      const deepLink = `/${entityType === "COMPANY" ? "companies" : "guilds"}/${entityId}?tab=decisions&decision=${dId}`;
      const truncQ = question.length > 60 ? question.slice(0, 57) + "…" : question;

      await notifyEntityFollowersAndMembers({
        entityType,
        entityId,
        entityName,
        actorUserId: creatorUserId,
        notifType: "ENTITY_NEW_DECISION",
        text: notifText("entityDecision", { entity: entityName, question: truncQ }),
        deepLinkUrl: deepLink,
      });
    } catch (err) {
      console.error("[Notifications] notifyDecisionCreated error:", err);
    }
  }, []);

  // ── Trigger: Ritual created — notify entity members + followers via bulk insert ──

  const notifyRitualCreated = useCallback(async ({ entityType, entityId, entityName, ritualTitle, creatorUserId }: { entityType: string; entityId: string; entityName: string; ritualTitle: string; creatorUserId: string }) => {
    try {
      // Une réunion de quête mène à la quête : notify-fan-out refuse un lien hors de l'entité prévenue.
      const deepLink = entityType === "QUEST"
        ? `/quests/${entityId}`
        : `/${entityType === "COMPANY" ? "companies" : "guilds"}/${entityId}?tab=rituals`;
      await notifyEntityFollowersAndMembers({
        entityType,
        entityId,
        entityName,
        actorUserId: creatorUserId,
        notifType: "ENTITY_NEW_RITUAL",
        text: notifText("entityMeeting", { entity: entityName, meeting: ritualTitle }),
        deepLinkUrl: deepLink,
      });
    } catch (err) {
      console.error("[Notifications] notifyRitualCreated error:", err);
    }
  }, []);

  return (
    <NotificationContext.Provider value={{
      notifications: dbNotifications, unreadCount, markAsRead, markAllAsRead,
      preferences, updatePreferences,
      notifyDecisionCreated, notifyRitualCreated,
    }}>
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  return useContext(NotificationContext);
}

// Re-export the snippet helper for use in CommentThread
export { stripMentionTokens };
