import { useQuery } from "@tanstack/react-query";
import { useDataClient } from "@/components/viewAs/ViewAsContext";
import type { GuildNetworkRow } from "@/lib/guildNetwork";

/** Tout ce à quoi une guilde est reliée, en une requête (guild_network, avec les droits de lecture de la personne). */
export function useGuildNetwork(guildId: string | undefined) {
  const { client, key } = useDataClient();
  return useQuery({
    queryKey: key(["guild-network", guildId]),
    enabled: !!guildId,
    staleTime: 60_000,
    queryFn: async (): Promise<GuildNetworkRow[]> => {
      const { data, error } = await (client as any).rpc("guild_network", { _guild_id: guildId });
      if (error) throw error;
      return (data ?? []) as GuildNetworkRow[];
    },
  });
}
