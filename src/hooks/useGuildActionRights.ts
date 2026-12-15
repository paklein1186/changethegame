import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useViewAs } from "@/components/viewAs/ViewAsContext";
import { guildActionMinLevel } from "@/lib/guildActionLevels";
import { SIMULATED_GUILD_LEVEL } from "@/lib/viewAs";

type Rights = { vote: boolean; propose: boolean };

/**
 * Ce que la personne connectée peut faire sur les décisions d'une guilde, répondu par la base (`my_guild_action_rights`).
 * En aperçu « Membre », on suppose un niveau 2 au lieu de lire les droits de l'admin qui regarde.
 */
export function useGuildActionRights({ guildId, features, isAdmin, isMember, enabled }: {
  guildId: string; features: unknown; isAdmin: boolean; isMember: boolean; enabled: boolean;
}) {
  const { session } = useAuth();
  const { mode } = useViewAs();
  const userId = session?.user?.id;
  const voteMinLevel = guildActionMinLevel(features, "vote");
  const proposeMinLevel = guildActionMinLevel(features, "propose");
  const { data, isError } = useQuery({
    queryKey: ["guild-action-rights", guildId, userId, voteMinLevel, proposeMinLevel],
    enabled: enabled && mode === null && !!userId,
    queryFn: async (): Promise<Rights> => {
      const { data, error } = await supabase.rpc("my_guild_action_rights" as never, { p_guild_id: guildId } as never);
      if (error) throw error;
      return data as unknown as Rights;
    },
  });
  if (mode !== null) {
    const simulated = (min: number) => isMember && SIMULATED_GUILD_LEVEL >= min;
    return { vote: simulated(voteMinLevel), propose: simulated(proposeMinLevel), voteMinLevel, loading: false };
  }
  // Réponse indisponible (réseau, base en retard sur le site) : on montre ce qu'un membre voyait, la base tranche au vote.
  if (isError) return { vote: isMember, propose: isAdmin || (isMember && proposeMinLevel === 2), voteMinLevel, loading: false };
  return { vote: isAdmin || !!data?.vote, propose: isAdmin || !!data?.propose, voteMinLevel, loading: enabled && !data };
}
