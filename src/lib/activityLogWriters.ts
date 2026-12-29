import { supabase } from "@/integrations/supabase/client";

/**
 * Le journal d'activité est écrit par la base (seuls les admins y écrivent directement) : l'écran ne donne que
 * l'identifiant de ce qu'il vient d'enregistrer, la base relit la ligne, vérifie l'appelant et n'inscrit que ce qui a
 * été enregistré, une fois, au nom de l'appelant (20270119660000). Une sous-tâche cochée est inscrite par le
 * déclencheur de quest_subtasks, sans appel.
 *
 * Ne lève jamais : une ligne de journal manquée ne doit pas casser l'action qui l'a causée.
 */
export const ACTIVITY_LOG_WRITERS = {
  quest_funded: { fn: "log_quest_funded", arg: "p_funding_id" },
  ocu_exit: { fn: "log_contributor_exit", arg: "p_exit_id" },
  ocu_distribution: { fn: "log_compensation_distribution", arg: "p_quest_id" },
} as const;

export type ActivityLogWriter = keyof typeof ACTIVITY_LOG_WRITERS;

export async function logActivity(kind: ActivityLogWriter, id: string): Promise<boolean> {
  const { fn, arg } = ACTIVITY_LOG_WRITERS[kind];
  try {
    const { data, error } = await (supabase as any).rpc(fn, { [arg]: id });
    if (error) {
      console.warn(`[${fn}] Activity not logged`, error.message);
      return false;
    }
    return ((data as { logged?: number } | null)?.logged ?? 0) > 0;
  } catch (err) {
    console.warn(`[${fn}] Activity not logged`, err);
    return false;
  }
}
