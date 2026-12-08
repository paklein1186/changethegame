-- Retour en arrière de 20270103090000_quest_meetings_managed_by_leads.sql : seule la personne qui a créé la quête
-- crée une réunion de quête, comme avant.
DROP POLICY IF EXISTS "Quest leads manage quest meeting attendees" ON public.ritual_attendees;
DROP POLICY IF EXISTS "Quest leads delete quest meeting dates" ON public.ritual_occurrences;
DROP POLICY IF EXISTS "Quest leads update quest meeting dates" ON public.ritual_occurrences;
DROP POLICY IF EXISTS "Quest leads schedule quest meetings" ON public.ritual_occurrences;
DROP POLICY IF EXISTS "Quest leads delete quest meetings" ON public.rituals;
DROP POLICY IF EXISTS "Quest leads update quest meetings" ON public.rituals;
DROP POLICY IF EXISTS "Quest leads create quest meetings" ON public.rituals;
CREATE POLICY "Quest owners can create quest rituals" ON public.rituals FOR INSERT
  WITH CHECK (quest_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.quests WHERE quests.id = rituals.quest_id AND quests.created_by_user_id = auth.uid()));
DROP FUNCTION IF EXISTS public.quest_meeting_manager(uuid, uuid);
