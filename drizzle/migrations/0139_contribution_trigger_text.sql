-- Clôturer une quête échouait (« invalid input value for enum contribution_type_enum: "subtask_completed" »,
-- 2026-12-13) : close_quest écrit une contribution TIME par porteur de tâche, et le déclencheur AFTER INSERT
-- trg_emit_ctg_on_contribution appelait la version de emit_ctg_on_contribution qui compare la colonne enum
-- contribution_type à des libellés de récompense ('quest_created', 'subtask_completed'…) qui n'en font pas partie.
-- La version corrigée (drizzle 0073) compare du texte ; on la réinstalle ici, sans dépendre de l'état du déclencheur
-- de vérification (0073 le créait sans le supprimer d'abord). Toute écriture dans contribution_logs en dépendait.
CREATE OR REPLACE FUNCTION public.emit_ctg_on_contribution() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_entity_id text; v_type text;
BEGIN
  IF NEW.status::text NOT IN ('verified', 'logged') THEN RETURN NEW; END IF;
  IF auth.uid() IS NULL AND coalesce(auth.role(), '') <> 'service_role' THEN RETURN NEW; END IF;
  v_type := CASE WHEN NEW.status::text = 'verified' THEN 'contribution_verified' ELSE NEW.contribution_type::text END;
  v_entity_id := CASE WHEN v_type IN ('quest_created', 'quest_completed') THEN NEW.quest_id::text
                      WHEN v_type = 'subtask_completed' THEN NEW.subtask_id::text
                      ELSE NEW.id::text END;
  PERFORM public.emit_ctg_for_contribution(NEW.user_id, v_type, v_entity_id, 'contribution_log', 'Auto-émission : ' || NEW.title);
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.emit_ctg_on_contribution() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_emit_ctg_on_verification ON public.contribution_logs;
CREATE TRIGGER trg_emit_ctg_on_verification AFTER UPDATE OF status ON public.contribution_logs
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status AND NEW.status = 'verified')
  EXECUTE FUNCTION public.emit_ctg_on_contribution();
