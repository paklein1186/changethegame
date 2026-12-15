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