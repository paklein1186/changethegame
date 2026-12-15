import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

// La distribution des Coins d'une quête passe par la base (quest_distribution, DistributionPanel) ; l'ancienne
// distribution faite depuis le navigateur (useValuePieActions) a été retirée le 2026-12-15.

// ── Types ────────────────────────────────────────────────────
export interface GuildWeight {
  id: string;
  guild_id: string;
  task_type: string;
  weight_factor: number;
}

export interface ValuePieEntry {
  id: string;
  quest_id: string;
  contributor_id: string;
  weighted_units: number;
  share_percent: number;
  coins_awarded: number;
  created_at: string;
  profile?: { name: string; avatar_url: string | null };
}

// ── Guild weight table ───────────────────────────────────────
export function useGuildWeights(guildId: string | undefined | null) {
  return useQuery({
    queryKey: ["guild-contribution-weights", guildId],
    enabled: !!guildId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("guild_contribution_weights" as any)
        .select("*")
        .eq("guild_id", guildId!)
        .order("task_type");
      if (error) throw error;
      return (data || []) as unknown as GuildWeight[];
    },
  });
}

// ── Value pie log for a quest ────────────────────────────────
export function useQuestValuePie(questId: string | undefined) {
  return useQuery({
    queryKey: ["quest-value-pie", questId],
    enabled: !!questId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("quest_value_pie_log" as any)
        .select("*")
        .eq("quest_id", questId!)
        .order("share_percent", { ascending: false });
      if (error) throw error;

      const entries = (data || []) as unknown as ValuePieEntry[];
      // Enrich with profiles
      const userIds = [...new Set(entries.map((e) => e.contributor_id))];
      if (userIds.length > 0) {
        const { data: profiles } = await supabase
          .from("profiles_public")
          .select("user_id, name, avatar_url")
          .in("user_id", userIds);
        const pMap = new Map((profiles || []).map((p) => [p.user_id, p]));
        entries.forEach((e) => {
          // Sans profil : un compte supprimé, affiché « Compte supprimé » par l'écran (src/lib/deletedAccount.ts).
          e.profile = pMap.get(e.contributor_id) as ValuePieEntry["profile"];
        });
      }
      return entries;
    },
  });
}

// ── DEFAULT TASK TYPES ───────────────────────────────────────
export const DEFAULT_TASK_TYPES = [
  "research",
  "facilitation",
  "coordination",
  "creative",
  "admin",
  "risk",
  "development",
  "design",
  "testing",
  "documentation",
] as const;

export type TaskType = (typeof DEFAULT_TASK_TYPES)[number] | string;

// ── Calculate & distribute the value pie ─────────────────────
