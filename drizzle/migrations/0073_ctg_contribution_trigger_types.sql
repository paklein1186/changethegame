CREATE OR REPLACE FUNCTION public.emit_ctg_on_contribution() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_entity_id text; v_type text;
BEGIN
 IF NEW.status NOT IN ('verified', 'logged') THEN RETURN NEW; END IF;
 IF auth.uid() IS NULL AND coalesce(auth.role(), '') <> 'service_role' THEN RETURN NEW; END IF;
 v_type := CASE WHEN NEW.status = 'verified' THEN 'contribution_verified' ELSE NEW.contribution_type::text END;
 v_entity_id := CASE WHEN v_type IN ('quest_created', 'quest_completed') THEN NEW.quest_id::text WHEN v_type = 'subtask_completed' THEN NEW.subtask_id::text ELSE NEW.id::text END;
 PERFORM public.emit_ctg_for_contribution(NEW.user_id, v_type, v_entity_id, 'contribution_log', 'Auto-émission : ' || NEW.title);
 RETURN NEW;
END $$;
CREATE TRIGGER trg_emit_ctg_on_verification AFTER UPDATE OF status ON public.contribution_logs FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status AND NEW.status = 'verified') EXECUTE FUNCTION public.emit_ctg_on_contribution();
NOTIFY pgrst, 'reload schema';