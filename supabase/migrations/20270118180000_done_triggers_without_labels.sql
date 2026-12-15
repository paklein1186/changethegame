-- Passer une sous-tâche à « faite » échouait partout (page de la quête, home, clôture par close_quest) avec
-- « invalid input value for enum contribution_type_enum: "subtask_completed" » (PA, 2026-12-14) : le déclencheur
-- trg_log_subtask_contribution (février 2026) écrivait lui-même une contribution avec le libellé de récompense
-- 'subtask_completed', que la colonne contribution_logs.contribution_type, devenue un enum (TIME, EXPENSES…), refuse.
-- La contribution d'une tâche faite est écrite par les écrans (subtaskContributionRow) et par close_quest, en TIME,
-- une fois par porteur : le déclencheur n'en écrit plus, il garde seulement la date et l'auteur de la clôture.
CREATE OR REPLACE FUNCTION public.log_subtask_contribution() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'DONE' AND (OLD.status IS NULL OR OLD.status <> 'DONE') THEN
    NEW.completed_at := now();
    NEW.completed_by_user_id := COALESCE(auth.uid(), NEW.assignee_user_id);
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.log_subtask_contribution() FROM PUBLIC, anon, authenticated;
-- Même cause que pour les sous-tâches (0169) : passer une quête à « terminée » (close_quest ou ses paramètres)
-- échouait avec « invalid input value for enum contribution_type_enum: "quest_completed" » (PA, 2026-12-14).
-- Le déclencheur trg_log_quest_completion_contribution (février 2026) écrivait une contribution-repère à 0 XP et
-- 0 crédit avec le libellé 'quest_completed', que l'enum de contribution_logs.contribution_type refuse. Aucune ligne
-- de ce genre n'existe en base : les récompenses de fin de quête passent par useQuestCompletionRewards et les
-- contributions des tâches par close_quest. Le déclencheur n'écrit donc plus rien ; on ne range pas ce repère sous
-- un type OCU (OTHER…), car il entrerait dans la répartition de la valeur de la quête.
CREATE OR REPLACE FUNCTION public.log_quest_completion_contribution() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.log_quest_completion_contribution() FROM PUBLIC, anon, authenticated;