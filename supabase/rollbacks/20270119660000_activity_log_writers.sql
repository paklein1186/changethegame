-- Retour en arrière de 20270119660000_activity_log_writers.sql : retire les trois fonctions d'écriture et remet
-- log_subtask_completed telle qu'en 20260216025722 (qui compare 'done' en minuscules et ne se déclenche donc jamais).

SET LOCAL lock_timeout = '5s';

DROP FUNCTION IF EXISTS public.log_quest_funded(uuid);
DROP FUNCTION IF EXISTS public.log_contributor_exit(uuid);
DROP FUNCTION IF EXISTS public.log_compensation_distribution(uuid);

CREATE OR REPLACE FUNCTION public.log_subtask_completed()
  RETURNS trigger
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.status = 'done' AND OLD.status != 'done' THEN
    INSERT INTO public.activity_log (actor_user_id, action_type, target_type, target_id, target_name, metadata)
    VALUES (
      COALESCE(auth.uid(), NEW.assignee_user_id),
      'subtask_completed',
      'subtask',
      NEW.id,
      NEW.title,
      jsonb_build_object('quest_id', NEW.quest_id)
    );
  END IF;
  RETURN NEW;
END;
$function$;

NOTIFY pgrst, 'reload schema';
