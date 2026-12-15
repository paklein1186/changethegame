import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useViewAs } from "@/components/viewAs/ViewAsContext";

/**
 * Note l'ouverture d'une quête par la personne connectée (`record_quest_visit`), pour trier « Mes quêtes en cours »
 * par dernière consultation. Une ligne par personne et par quête, lue par elle seule ; une erreur ne gêne pas la page.
 * En aperçu (« Voir en tant que », src/lib/viewAs.ts), aucune visite n'est notée.
 */
export function useRecordQuestVisit(questId: string | undefined, userId: string | undefined, ready: boolean) {
  const qc = useQueryClient();
  const { readOnly } = useViewAs();
  useEffect(() => {
    if (!questId || !userId || !ready || readOnly) return;
    let cancelled = false;
    supabase.rpc("record_quest_visit", { p_quest_id: questId }).then(({ error }) => {
      if (!cancelled && !error) qc.invalidateQueries({ queryKey: ["my-active-quests", userId] });
    });
    return () => { cancelled = true; };
  }, [questId, userId, ready, readOnly, qc]);
}
