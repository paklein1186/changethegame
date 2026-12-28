import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { needLinkMap, type SubtaskNeedLink } from "@/lib/needTasks";

/** Les tâches d'une quête nées d'une réponse à un besoin, avec le titre du besoin. */
export function useQuestSubtaskNeedLinks(questId: string) {
  return useQuery({
    queryKey: ["quest-subtask-need-links", questId],
    enabled: !!questId,
    staleTime: 60_000,
    queryFn: async (): Promise<Map<string, SubtaskNeedLink>> => {
      const { data, error } = await (supabase as any).from("quest_subtask_need_links")
        .select("subtask_id, need_id, proposal_id").eq("quest_id", questId);
      // Table absente tant que la migration n'est pas appliquée : aucune tâche reliée plutôt qu'une erreur.
      if (error || !data?.length) return new Map();
      const ids = [...new Set((data as { need_id: string }[]).map((r) => r.need_id))];
      const { data: needs } = await supabase.from("quest_needs").select("id, title").in("id", ids);
      return needLinkMap(data, (needs ?? []) as { id: string; title: string | null }[]);
    },
  });
}
