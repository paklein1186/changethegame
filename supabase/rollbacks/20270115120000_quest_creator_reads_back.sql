-- Annule 20270115120000_quest_creator_reads_back.sql (la création de quête par l'app échouera de nouveau).
DROP POLICY IF EXISTS "Quest access: visible to its audience" ON public.quests;
CREATE POLICY "Quest access: visible to its audience" ON public.quests AS RESTRICTIVE FOR SELECT
  USING (public.can_view_quest(id));
