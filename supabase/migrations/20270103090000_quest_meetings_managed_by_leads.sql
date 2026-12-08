-- Réunions de quête gérées par ses responsables (décision de PA du 9/12).
--
-- Avant : seule la personne qui avait créé la quête pouvait créer une réunion de quête, et personne (hors admins de
-- la plateforme) ne pouvait en programmer une date, la modifier, la clore ni gérer ses participants : ces règles ne
-- visaient que les réunions de guilde (rituals.guild_id). Une quête activée depuis le site n'avait donc qu'une
-- personne pour programmer ses réunions.
-- Maintenant, comme pour les réunions créées depuis le site (site_quest_meeting) : les responsables de la quête
-- (créateur, leads, coordination : is_quest_admin), tant qu'ils peuvent y écrire (quest_accepts_writes).
-- Réunions de guilde inchangées. Lecture inchangée (contenu de la quête).
-- Retour en arrière : supabase/rollbacks/20270103090000_quest_meetings_managed_by_leads.sql.

CREATE OR REPLACE FUNCTION public.quest_meeting_manager(_quest_id uuid, _user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _quest_id IS NOT NULL AND _user_id IS NOT NULL
     AND public.is_quest_admin(_quest_id, _user_id) AND public.quest_accepts_writes(_quest_id, _user_id)
$$;
REVOKE ALL ON FUNCTION public.quest_meeting_manager(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.quest_meeting_manager(uuid, uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS "Quest owners can create quest rituals" ON public.rituals;
DROP POLICY IF EXISTS "Quest leads create quest meetings" ON public.rituals;
CREATE POLICY "Quest leads create quest meetings" ON public.rituals FOR INSERT
  WITH CHECK (public.quest_meeting_manager(quest_id, auth.uid()) AND created_by_user_id = auth.uid());
DROP POLICY IF EXISTS "Quest leads update quest meetings" ON public.rituals;
CREATE POLICY "Quest leads update quest meetings" ON public.rituals FOR UPDATE
  USING (public.quest_meeting_manager(quest_id, auth.uid()))
  WITH CHECK (public.quest_meeting_manager(quest_id, auth.uid()));
DROP POLICY IF EXISTS "Quest leads delete quest meetings" ON public.rituals;
CREATE POLICY "Quest leads delete quest meetings" ON public.rituals FOR DELETE
  USING (public.quest_meeting_manager(quest_id, auth.uid()));

DROP POLICY IF EXISTS "Quest leads schedule quest meetings" ON public.ritual_occurrences;
CREATE POLICY "Quest leads schedule quest meetings" ON public.ritual_occurrences FOR INSERT
  WITH CHECK (public.quest_meeting_manager(public.ritual_quest_id(ritual_id), auth.uid()));
DROP POLICY IF EXISTS "Quest leads update quest meeting dates" ON public.ritual_occurrences;
CREATE POLICY "Quest leads update quest meeting dates" ON public.ritual_occurrences FOR UPDATE
  USING (public.quest_meeting_manager(public.ritual_quest_id(ritual_id), auth.uid()))
  WITH CHECK (public.quest_meeting_manager(public.ritual_quest_id(ritual_id), auth.uid()));
DROP POLICY IF EXISTS "Quest leads delete quest meeting dates" ON public.ritual_occurrences;
CREATE POLICY "Quest leads delete quest meeting dates" ON public.ritual_occurrences FOR DELETE
  USING (public.quest_meeting_manager(public.ritual_quest_id(ritual_id), auth.uid()));

DROP POLICY IF EXISTS "Quest leads manage quest meeting attendees" ON public.ritual_attendees;
CREATE POLICY "Quest leads manage quest meeting attendees" ON public.ritual_attendees FOR ALL
  USING (public.quest_meeting_manager(public.ritual_occurrence_quest_id(occurrence_id), auth.uid()))
  WITH CHECK (public.quest_meeting_manager(public.ritual_occurrence_quest_id(occurrence_id), auth.uid()));
