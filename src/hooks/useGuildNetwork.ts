import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { GuildNetworkRow } from "@/lib/guildNetwork";

/** Tout ce à quoi une guilde est reliée, en une requête (guild_network, avec les droits de lecture de la personne). */
export function useGuildNetwork(guildId: string | undefined) {
  return useQuery({
    queryKey: ["guild-network", guildId],
    enabled: !!guildId,
    staleTime: 60_000,
    queryFn: async (): Promise<GuildNetworkRow[]> => {
      const { data, error } = await (supabase as any).rpc("guild_network", { _guild_id: guildId });
      if (error) throw error;
      return (data ?? []) as GuildNetworkRow[];
    },
  });
}
