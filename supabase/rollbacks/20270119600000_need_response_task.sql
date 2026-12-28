-- Retour arrière de 20270119600000_need_response_task : la fonction du déclencheur d'avant, puis la table et la fonction.
-- Les tâches déjà créées restent dans leurs quêtes.
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.quest_proposal_after_decision()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_user uuid;
BEGIN
  IF OLD.status <> 'PENDING' OR NEW.status = 'PENDING' THEN RETURN NULL; END IF;
  UPDATE quest_proposal_responders SET status = 'expired', responded_at = now()
   WHERE proposal_id = NEW.id AND status = 'invited';
  IF NEW.status = 'ACCEPTED' THEN
    FOREACH v_user IN ARRAY public.need_response_engaged(NEW.id) LOOP
      PERFORM public.need_response_register(NEW.quest_id, v_user);
    END LOOP;
  END IF;
  RETURN NULL;
END $$;

DROP FUNCTION IF EXISTS public.need_response_create_task(uuid);
DROP TABLE IF EXISTS public.quest_subtask_need_links;

NOTIFY pgrst, 'reload schema';
