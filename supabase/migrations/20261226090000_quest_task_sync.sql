-- Synchronisation des tâches et du registre des quêtes avec la base Trois-Tiers (décision de PA du 4/12/2026).
-- Suite de 20261225090000_quest_classes_register.sql.
--
-- 1. Les tâches gardent leur date de mise à jour (rien ne la tenait), et la date de la dernière écriture venue du
--    site : guild-quest-sync renvoie au site ce qui a bougé sur CTG depuis (tâche prise, cochée), pas ce qu'il a écrit.
-- 2. Une personne peut se retirer d'une quête (référence du 26/11 : « informées au préalable et libres de se
--    retirer »). Aucune règle ne le permettait : effacer sa participation n'effaçait rien. Le retrait est mémorisé
--    pour que la synchronisation du registre ne la réinscrive pas ; il s'efface si elle revient d'elle-même.

-- ---------------------------------------------------------------------------
-- 1. Dates des tâches
-- ---------------------------------------------------------------------------
ALTER TABLE public.quest_subtasks ADD COLUMN IF NOT EXISTS external_synced_at timestamptz;

CREATE OR REPLACE FUNCTION public.quest_subtasks_touch()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  -- Écriture du site : la date de mise à jour est celle de la synchronisation, pour ne pas la lui renvoyer.
  IF NEW.external_synced_at IS DISTINCT FROM OLD.external_synced_at AND NEW.external_synced_at IS NOT NULL THEN
    NEW.updated_at := NEW.external_synced_at;
  ELSE
    NEW.updated_at := now();
  END IF;
  -- Cochée : qui et quand, si l'écran ne l'a pas dit.
  IF NEW.status = 'DONE' AND OLD.status IS DISTINCT FROM 'DONE' THEN
    NEW.completed_at := coalesce(NEW.completed_at, now());
    NEW.completed_by_user_id := coalesce(NEW.completed_by_user_id, auth.uid());
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_quest_subtasks_touch ON public.quest_subtasks;
CREATE TRIGGER trg_quest_subtasks_touch BEFORE UPDATE ON public.quest_subtasks
  FOR EACH ROW EXECUTE FUNCTION public.quest_subtasks_touch();

CREATE INDEX IF NOT EXISTS idx_quest_subtasks_quest_updated ON public.quest_subtasks (quest_id, updated_at);

-- ---------------------------------------------------------------------------
-- 2. Se retirer d'une quête
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.quest_register_optouts (
  quest_id uuid NOT NULL REFERENCES public.quests(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (quest_id, user_id)
);
ALTER TABLE public.quest_register_optouts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "People read their own quest withdrawals" ON public.quest_register_optouts;
CREATE POLICY "People read their own quest withdrawals" ON public.quest_register_optouts FOR SELECT TO authenticated
  USING (user_id = auth.uid());
REVOKE INSERT, UPDATE, DELETE ON public.quest_register_optouts FROM anon, authenticated;
GRANT SELECT ON public.quest_register_optouts TO authenticated;

-- Chacun peut quitter une quête (sauf la personne qui l'a créée : elle en reste responsable).
DROP POLICY IF EXISTS "Participants can leave a quest" ON public.quest_participants;
CREATE POLICY "Participants can leave a quest" ON public.quest_participants FOR DELETE TO authenticated
  USING (user_id = auth.uid()
         AND NOT EXISTS (SELECT 1 FROM public.quests q WHERE q.id = quest_id AND q.created_by_user_id = auth.uid()));
GRANT DELETE ON public.quest_participants TO authenticated;

-- Retrait par la personne elle-même (effacement, ou statut qui n'est plus actif) : mémorisé.
-- Retour par la personne elle-même : le retrait s'efface. Le serveur et les responsables ne laissent pas de trace.
CREATE OR REPLACE FUNCTION public.track_quest_withdrawal()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RETURN NULL;
  END IF;
  IF TG_OP = 'DELETE' THEN
    IF OLD.user_id = v_uid THEN
      INSERT INTO quest_register_optouts (quest_id, user_id) VALUES (OLD.quest_id, OLD.user_id) ON CONFLICT DO NOTHING;
    END IF;
  ELSIF NEW.user_id = v_uid THEN
    IF upper(coalesce(NEW.status, 'ACTIVE')) IN ('ACTIVE', 'ACCEPTED', 'APPROVED', 'COMPLETED', 'INVITED', 'PENDING') THEN
      DELETE FROM quest_register_optouts WHERE quest_id = NEW.quest_id AND user_id = NEW.user_id;
    ELSE
      INSERT INTO quest_register_optouts (quest_id, user_id) VALUES (NEW.quest_id, NEW.user_id) ON CONFLICT DO NOTHING;
    END IF;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS trg_track_quest_withdrawal ON public.quest_participants;
CREATE TRIGGER trg_track_quest_withdrawal AFTER INSERT OR UPDATE OF status OR DELETE ON public.quest_participants
  FOR EACH ROW EXECUTE FUNCTION public.track_quest_withdrawal();

REVOKE EXECUTE ON FUNCTION public.track_quest_withdrawal() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.quest_subtasks_touch() FROM PUBLIC, anon, authenticated;
