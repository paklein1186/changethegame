-- Retour arrière de supabase/migrations/20270118140000_methodology_proposals.sql.
-- Les méthodologies proposées par l'assistant disparaissent (les méthodologies déjà créées restent) : les contraintes
-- d'avant ne les acceptent pas. La garde reprend sa version de 20270117235000_guild_network.sql.
DROP FUNCTION IF EXISTS public.propose_methodologies(jsonb, text, text);
DELETE FROM public.assistant_proposals WHERE kind = 'methodologie';
ALTER TABLE public.assistant_proposals DROP CONSTRAINT IF EXISTS assistant_proposals_kind_check;
ALTER TABLE public.assistant_proposals ADD CONSTRAINT assistant_proposals_kind_check
  CHECK (kind IN ('besoin', 'ressource', 'nouvelle', 'tache', 'projet', 'acteur'));
ALTER TABLE public.assistant_proposals DROP CONSTRAINT IF EXISTS assistant_proposals_target_check;
ALTER TABLE public.assistant_proposals ADD CONSTRAINT assistant_proposals_target_check
  CHECK ((quest_id IS NOT NULL) <> (guild_id IS NOT NULL));

CREATE OR REPLACE FUNCTION public.guard_assistant_proposal()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_settings record;
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
       (OLD.status = 'pending' AND NEW.status IN ('applied', 'auto_applied', 'dismissed', 'a_inviter'))
    OR (OLD.status = 'a_inviter' AND NEW.status IN ('applied', 'dismissed'))
    OR (OLD.status = 'applied' AND NEW.status = 'dismissed' AND OLD.kind = 'acteur' AND OLD.applied_id IS NULL)) THEN
    RAISE EXCEPTION 'Proposition déjà traitée' USING ERRCODE = '22023';
  END IF;
  IF NEW.status = 'pending' AND (NEW.applied_id IS NOT NULL OR NEW.decided_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Une proposition à traiter n''a pas de décision' USING ERRCODE = '22023';
  END IF;
  IF NEW.status = 'auto_applied' AND OLD.status = 'pending' THEN
    SELECT auto_kinds, auto_internal INTO v_settings FROM assistant_settings WHERE user_id = NEW.user_id;
    IF NEW.kind IN ('projet', 'acteur') OR v_settings IS NULL OR NOT (NEW.kind = ANY(v_settings.auto_kinds))
       OR (NEW.source_visibility = 'interne' AND NOT v_settings.auto_internal) THEN
      RAISE EXCEPTION 'Cette proposition attend l''accord de la personne' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF NEW.status NOT IN ('pending', 'a_inviter') AND NEW.decided_at IS NULL THEN NEW.decided_at := now(); END IF;
  RETURN NEW;
END $$;

NOTIFY pgrst, 'reload schema';
