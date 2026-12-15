-- Le registre partout (lot 5 de l'audit d'appartenance, point 7 ; décision de PA du 2026-12-15 : une entrée acceptée
-- donne le niveau contributeur, ce que decide_quest_join fait déjà).
--
-- Plusieurs écrans inscrivent encore des participants sans niveau (QuestCreate, Onboarding « LEAD », MyTaskBoard,
-- WorkTasksTab, initiativeStart, l'invitation de QuestExploreTab) : une ligne sans access_level garde l'ancien
-- régime de rôles (équipe, admin pour ADMIN/OWNER/HOST/CO_HOST), qui n'était voulu que pour les participants
-- d'avant le registre. Désormais toute nouvelle ligne reçoit un niveau : lead pour un rôle d'administration (le
-- créateur qui s'inscrit), contributeur sinon. guard_quest_participant s'applique avant (le nom du déclencheur
-- le fait passer après) : quelqu'un qui n'est pas responsable n'obtient toujours que contributeur ou suivi.
-- Les lignes existantes sans niveau ne changent pas (elles gardent leurs droits d'avant le registre).
-- Annulation : supabase/rollbacks/20270119360000_quest_participant_level_default.sql

CREATE OR REPLACE FUNCTION public.quest_participant_level_default()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.access_level IS NULL THEN
    NEW.access_level := CASE WHEN upper(coalesce(NEW.role::text, '')) IN ('ADMIN', 'OWNER', 'HOST', 'CO_HOST', 'LEAD')
                             THEN 'lead' ELSE 'contributeur' END;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.quest_participant_level_default() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_quest_participant_level_default ON public.quest_participants;
CREATE TRIGGER trg_quest_participant_level_default BEFORE INSERT ON public.quest_participants
  FOR EACH ROW EXECUTE FUNCTION public.quest_participant_level_default();
