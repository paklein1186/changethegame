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