import { useQuery } from "@tanstack/react-query";
import { useDataClient } from "@/components/viewAs/ViewAsContext";

/**
 * Nombre de membres de ces guildes, pour un visiteur sans compte (décision de PA, 2026-12-11) : guild_members lui
 * reste fermé, `guild_member_counts` ne rend qu'un nombre, et rien pour une guilde sur invitation.
 */
export function useGuildMemberCounts(guildIds: string[], enabled = true) {
  const ids = [...new Set(guildIds)].sort().slice(0, 500);
  const { client, key } = useDataClient();
  return useQuery({
    queryKey: key(["guild-member-counts", ids]),
    enabled: enabled && ids.length > 0,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await client.rpc("guild_member_counts", { p_guild_ids: ids });
      if (error) throw error;
      return new Map((data ?? []).map((r) => [r.guild_id, r.member_count]));
    },
  });
}
