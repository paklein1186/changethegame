import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { sendNotifications } from "@/lib/sendNotifications";
import { useToast } from "@/hooks/use-toast";
import { useXpCredits } from "@/hooks/useXpCredits";
import { XP_EVENT_TYPES } from "@/lib/xpCreditsConfig";
import { uiLanguage } from "@/lib/language";
import { localizeTerritory } from "@/lib/territoryName";

/* ───── Territory detail ───── */

// `name` est affiché dans la langue de l'interface ; `reference_name` garde le nom de référence.
export function useTerritoryDetail(id: string | undefined) {
  const { i18n } = useTranslation();
  const language = uiLanguage(i18n.language);
  const isUuid = !!id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
  return useQuery({
    queryKey: ["territory-detail", id],
    queryFn: async () => {
      if (isUuid) {
        const { data, error } = await supabase
          .from("territories")
          .select("*")
          .eq("id", id!)
          .single();
        if (error) throw error;
        return data;
      }
      // Adresse lisible : d'abord l'adresse du territoire (/territories/bourgogne-franche-comte, liens des publications),
      // puis son nom (routes générées comme /territories/Toulouse).
      const decoded = decodeURIComponent(id!);
      const { data: bySlug } = await supabase
        .from("territories")
        .select("*")
        .eq("slug", decoded.toLowerCase())
        .eq("is_deleted", false)
        .limit(1)
        .maybeSingle();
      if (bySlug) return bySlug;
      const { data, error } = await supabase
        .from("territories")
        .select("*")
        .ilike("name", decoded)
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    select: (data) => (data ? localizeTerritory(data, language) : data),
    enabled: !!id,
  });
}

/* ───── Territory Excerpts ───── */

export interface TerritoryExcerpt {
  id: string;
  territory_id: string;
  text: string;
  synthesis: string | null;
  source_prompt: string | null;
  created_by_user_id: string | null;
  upvote_count: number;
  source_memory_entry_id: string | null;
  source_quest_id: string | null;
  is_deleted: boolean;
  created_at: string;
  // joined
  contributor_name?: string | null;
  contributor_avatar?: string | null;
}

export function useTerritoryExcerpts(territoryId: string | undefined, sort: "top" | "recent" = "top") {
  return useQuery({
    queryKey: ["territory-excerpts", territoryId, sort],
    queryFn: async () => {
      let q = supabase
        .from("territory_excerpts" as any)
        .select("*")
        .eq("territory_id", territoryId!)
        .eq("is_deleted", false);
      if (sort === "top") q = q.order("upvote_count", { ascending: false });
      else q = q.order("created_at", { ascending: false });
      const { data, error } = await q;
      if (error) throw error;
      const excerpts = (data ?? []) as unknown as TerritoryExcerpt[];

      // Fetch contributor profiles
      const userIds = [...new Set(excerpts.filter(e => e.created_by_user_id).map(e => e.created_by_user_id!))];
      if (userIds.length > 0) {
        const { data: profiles } = await supabase
          .from("profiles")
          .select("user_id, name, avatar_url")
          .in("user_id", userIds);
        const profileMap = new Map((profiles ?? []).map((p: any) => [p.user_id, p]));
        excerpts.forEach(e => {
          const p = e.created_by_user_id ? profileMap.get(e.created_by_user_id) : null;
          if (p) {
            e.contributor_name = p.name;
            e.contributor_avatar = p.avatar_url;
          }
        });
      }
      return excerpts;
    },
    enabled: !!territoryId,
  });
}

export function useExcerptUserUpvotes(territoryId: string | undefined, userId: string | undefined) {
  return useQuery({
    queryKey: ["territory-excerpt-upvotes-user", territoryId, userId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("territory_excerpt_upvotes" as any)
        .select("excerpt_id")
        .eq("user_id", userId!);
      if (error) throw error;
      return new Set((data ?? []).map((r: any) => r.excerpt_id));
    },
    enabled: !!territoryId && !!userId,
  });
}

export function useToggleExcerptUpvote() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { toast } = useToast();
  const { grantXp } = useXpCredits();

  return useMutation({
    mutationFn: async ({ excerptId, userId, isUpvoted, authorUserId }: {
      excerptId: string; userId: string; isUpvoted: boolean; authorUserId: string | null;
    }) => {
      if (isUpvoted) {
        await supabase.from("territory_excerpt_upvotes" as any).delete().eq("excerpt_id", excerptId).eq("user_id", userId);
      } else {
        await supabase.from("territory_excerpt_upvotes" as any).insert({ excerpt_id: excerptId, user_id: userId } as any);
        // Award XP to author
        if (authorUserId && authorUserId !== userId) {
          try {
            await grantXp(authorUserId, { type: XP_EVENT_TYPES.TERRITORY_EXCERPT_UPVOTE_AUTHOR as any, relatedEntityId: excerptId });
          } catch { // ignored
          }
        }
        // Small XP for curator
        try {
          await grantXp(userId, { type: XP_EVENT_TYPES.TERRITORY_EXCERPT_UPVOTE_CURATOR as any, relatedEntityId: excerptId }, true);
        } catch { // ignored
        }
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["territory-excerpts"] });
      qc.invalidateQueries({ queryKey: ["territory-excerpt-upvotes-user"] });
    },
    onError: (e: any) => {
      toast({ title: t("uiUseTerritoryDetail.failed"), description: e.message, variant: "destructive" });
    },
  });
}

export function useCreateExcerpt() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { toast } = useToast();
  const { grantXp } = useXpCredits();

  return useMutation({
    mutationFn: async (entry: {
      territory_id: string;
      text: string;
      synthesis?: string;
      source_prompt?: string;
      created_by_user_id: string;
      source_memory_entry_id?: string;
      source_chat_log_id?: string;
    }) => {
      const { data, error } = await supabase
        .from("territory_excerpts" as any)
        .insert(entry as any)
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: async (data, vars) => {
      qc.invalidateQueries({ queryKey: ["territory-excerpts", vars.territory_id] });
      toast({ title: t("uiUseTerritoryDetail.excerptSavedToLibrary") });
      try {
        await grantXp(vars.created_by_user_id, {
          type: XP_EVENT_TYPES.TERRITORY_EXCERPT_CREATED as any,
          relatedEntityId: (data as any)?.id,
          territoryId: vars.territory_id,
        });
      } catch { // ignored
      }
    },
    onError: (e: any) => {
      toast({ title: t("uiUseTerritoryDetail.failedToSaveExcerpt"), description: e.message, variant: "destructive" });
    },
  });
}

/* ───── Delete Excerpt (soft) ───── */

export function useDeleteExcerpt() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: async ({ excerptId }: { excerptId: string; territoryId: string }) => {
      const { error } = await supabase
        .from("territory_excerpts" as any)
        .update({ is_deleted: true, deleted_at: new Date().toISOString() } as any)
        .eq("id", excerptId);
      if (error) throw error;
    },
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["territory-excerpts", vars.territoryId] });
      toast({ title: t("uiUseTerritoryDetail.excerptRemoved") });
    },
    onError: (e: any) => {
      toast({ title: t("uiUseTerritoryDetail.failedToDelete"), description: e.message, variant: "destructive" });
    },
  });
}

/* ───── Report Excerpt ───── */

export function useReportExcerpt() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: async ({ excerptId, userId, reason, customReason }: {
      excerptId: string; userId: string; reason: string; customReason?: string;
    }) => {
      // Insert report
      const { error } = await supabase
        .from("territory_excerpt_reports" as any)
        .insert({ excerpt_id: excerptId, reported_by_user_id: userId, reason, custom_reason: customReason } as any);
      if (error) throw error;

      // Notify platform admins (user_roles; profiles.role holds the person's profile type, not an admin flag)
      const { data: admins } = await supabase
        .from("user_roles")
        .select("user_id")
        .in("role", ["admin", "superadmin"])
        .limit(20);
      if (admins && admins.length > 0) {
        const adminIds = [...new Set(admins.map((a: any) => a.user_id as string))];
        const notifications = adminIds.map((id) => ({
          user_id: id,
          type: "excerpt_report",
          title: t("uiUseTerritoryDetail.excerptReported"),
          body: `Reason: ${reason}${customReason ? ` — ${customReason}` : ""}`,
          related_entity_type: "territory_excerpt",
          related_entity_id: excerptId,
        }));
        await sendNotifications(notifications);
      }
    },
    onSuccess: () => {
      toast({ title: t("uiUseTerritoryDetail.reportSubmitted"), description: t("uiUseTerritoryDetail.adminsHaveBeenNotified") });
    },
    onError: (e: any) => {
      toast({ title: t("uiUseTerritoryDetail.failedToReport"), description: e.message, variant: "destructive" });
    },
  });
}

/* ───── Territory Chat Logs ───── */

export interface TerritoryChatMessage {
  id: string;
  territory_id: string;
  user_id: string | null;
  message_role: "USER" | "AI";
  content: string;
  is_knowledge_contribution: boolean;
  linked_memory_entry_id: string | null;
  created_at: string;
}

export function useTerritoryChat(territoryId: string | undefined) {
  return useQuery({
    queryKey: ["territory-chat", territoryId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("territory_chat_logs" as any)
        .select("*")
        .eq("territory_id", territoryId!)
        .order("created_at", { ascending: true })
        .limit(100);
      if (error) throw error;
      return (data ?? []) as unknown as TerritoryChatMessage[];
    },
    enabled: !!territoryId,
  });
}

export function useInsertChatMessage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (msg: {
      territory_id: string;
      user_id: string | null;
      message_role: "USER" | "AI";
      content: string;
      is_knowledge_contribution?: boolean;
      linked_memory_entry_id?: string;
    }) => {
      const { data, error } = await supabase
        .from("territory_chat_logs" as any)
        .insert(msg as any)
        .select()
        .single();
      if (error) throw error;
      return data as unknown as TerritoryChatMessage;
    },
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["territory-chat", vars.territory_id] });
    },
  });
}

/* ───── Territory stats (quests, entities in territory) ───── */

export function useTerritoryStats(territoryId: string | undefined) {
  return useQuery({
    queryKey: ["territory-stats", territoryId],
    queryFn: async () => {
      const { getAllTerritoryIds } = await import("@/lib/territoryIds");
      const ids = await getAllTerritoryIds(territoryId!);

      // Count quests linked to this territory + descendants + bioregion members
      const [questsRes, guildsRes, podsRes, memoryRes] = await Promise.all([
        supabase.from("quest_territories" as any).select("id", { count: "exact", head: true }).in("territory_id", ids),
        supabase.from("guild_territories").select("id", { count: "exact", head: true }).in("territory_id", ids),
        supabase.from("pod_territories").select("id", { count: "exact", head: true }).in("territory_id", ids),
        supabase.from("territory_memory" as any).select("id", { count: "exact", head: true }).eq("territory_id", territoryId!),
      ]);
      return {
        quests: questsRes.count ?? 0,
        guilds: guildsRes.count ?? 0,
        pods: podsRes.count ?? 0,
        memoryEntries: memoryRes.count ?? 0,
      };
    },
    enabled: !!territoryId,
  });
}
