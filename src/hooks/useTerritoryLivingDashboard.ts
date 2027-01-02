import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface TerritoryLivingDashboardData {
  natural_systems_count: number;
  natural_systems_by_type: Record<string, number>;
  avg_health_index: number;
  critical_systems_count: number;
  stressed_systems_count: number;
  stable_systems_count: number;
  thriving_systems_count: number;
  eco_quests_last_30d: number;
  eco_quests_completed_last_30d: number;
  unique_stewards_last_30d: number;
  active_guilds_last_30d: number;
  credits_budgeted_last_90d: number;
  credits_spent_last_90d: number;
  xp_from_eco_quests_last_90d: number;
  biopoints_distributed_last_90d: number;
  top_steward_users: {
    user_id: string;
    display_name: string;
    total_steward_weight: number;
    eco_quests_count: number;
  }[];
  top_steward_guilds: {
    guild_id: string;
    name: string;
    total_steward_weight: number;
    eco_quests_count: number;
  }[];
  mini_otg_graph: {
    nodes: { type: string; id: string }[];
    edges: {
      from_type: string;
      from_id: string;
      to_type: string;
      to_id: string;
      edge_type: string;
      weight: number;
    }[];
  };
}

export function useTerritoryLivingDashboard(territoryId: string | undefined) {
  return useQuery<TerritoryLivingDashboardData>({
    queryKey: ["territory-living-dashboard", territoryId],
    enabled: !!territoryId,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc(
        "get_territory_living_dashboard" as any,
        { p_territory_id: territoryId! }
      );
      if (error) throw error;
      return data as unknown as TerritoryLivingDashboardData;
    },
  });
}

export interface TerritoryNaturalSystem {
  id: string;
  name: string;
  kingdom: string;
  system_type: string;
  /** null : jamais mesuré (système détecté). */
  health_index: number | null;
  picture_url: string | null;
  description: string | null;
  /** Le type, ou « plants » pour les arbres. */
  group_key: string;
  group_total: number;
}

/** Combien de systèmes par groupe avant « Voir plus ». */
export const NATURAL_SYSTEMS_PER_GROUP = 6;

/** Systèmes naturels du territoire et de ce qu'il contient : les premiers de chaque groupe, ou tout un groupe. */
export function useTerritoryNaturalSystems(territoryId: string | undefined, group: string | null = null, enabled = true) {
  return useQuery<TerritoryNaturalSystem[]>({
    queryKey: ["territory-natural-systems-rpc", territoryId, group],
    enabled: !!territoryId && enabled,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("territory_natural_systems" as any, {
        p_territory_id: territoryId!, p_group: group, p_limit: group ? 300 : NATURAL_SYSTEMS_PER_GROUP,
      } as any);
      if (error) throw error;
      return (data ?? []) as unknown as TerritoryNaturalSystem[];
    },
  });
}

/** Nombre de systèmes, tous groupes réunis. */
export const naturalSystemsTotal = (systems: TerritoryNaturalSystem[]): number =>
  [...new Map(systems.map((s) => [s.group_key, s.group_total])).values()].reduce((a, b) => a + b, 0);
