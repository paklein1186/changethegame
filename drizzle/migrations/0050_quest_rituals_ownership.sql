ALTER TABLE public.rituals ALTER COLUMN guild_id DROP NOT NULL;
ALTER TABLE public.rituals ADD CONSTRAINT rituals_owner_present CHECK (guild_id IS NOT NULL OR quest_id IS NOT NULL);

CREATE POLICY "Quest owners can update quest rituals" ON public.rituals FOR UPDATE TO authenticated
USING (quest_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.quests q WHERE q.id = rituals.quest_id AND q.created_by_user_id = (select auth.uid())))
WITH CHECK (quest_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.quests q WHERE q.id = rituals.quest_id AND q.created_by_user_id = (select auth.uid())));

CREATE POLICY "Quest owners can delete quest rituals" ON public.rituals FOR DELETE TO authenticated
USING (quest_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.quests q WHERE q.id = rituals.quest_id AND q.created_by_user_id = (select auth.uid())));

CREATE POLICY "Quest owners can create quest ritual occurrences" ON public.ritual_occurrences FOR INSERT TO authenticated
WITH CHECK (EXISTS (SELECT 1 FROM public.rituals r JOIN public.quests q ON q.id = r.quest_id WHERE r.id = ritual_occurrences.ritual_id AND r.quest_id IS NOT NULL AND q.created_by_user_id = (select auth.uid())));

CREATE POLICY "Quest owners can update quest ritual occurrences" ON public.ritual_occurrences FOR UPDATE TO authenticated
USING (EXISTS (SELECT 1 FROM public.rituals r JOIN public.quests q ON q.id = r.quest_id WHERE r.id = ritual_occurrences.ritual_id AND r.quest_id IS NOT NULL AND q.created_by_user_id = (select auth.uid())))
WITH CHECK (EXISTS (SELECT 1 FROM public.rituals r JOIN public.quests q ON q.id = r.quest_id WHERE r.id = ritual_occurrences.ritual_id AND r.quest_id IS NOT NULL AND q.created_by_user_id = (select auth.uid())));

CREATE POLICY "Quest owners can delete quest ritual occurrences" ON public.ritual_occurrences FOR DELETE TO authenticated
USING (EXISTS (SELECT 1 FROM public.rituals r JOIN public.quests q ON q.id = r.quest_id WHERE r.id = ritual_occurrences.ritual_id AND r.quest_id IS NOT NULL AND q.created_by_user_id = (select auth.uid())));

CREATE POLICY "Quest owners manage quest ritual attendees" ON public.ritual_attendees FOR ALL TO authenticated
USING (EXISTS (SELECT 1 FROM public.ritual_occurrences ro JOIN public.rituals r ON r.id = ro.ritual_id JOIN public.quests q ON q.id = r.quest_id WHERE ro.id = ritual_attendees.occurrence_id AND r.quest_id IS NOT NULL AND q.created_by_user_id = (select auth.uid())))
WITH CHECK (EXISTS (SELECT 1 FROM public.ritual_occurrences ro JOIN public.rituals r ON r.id = ro.ritual_id JOIN public.quests q ON q.id = r.quest_id WHERE ro.id = ritual_attendees.occurrence_id AND r.quest_id IS NOT NULL AND q.created_by_user_id = (select auth.uid())));

NOTIFY pgrst, 'reload schema';