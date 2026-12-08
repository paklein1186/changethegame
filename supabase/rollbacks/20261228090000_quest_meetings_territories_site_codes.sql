-- Annule supabase/migrations/20261228090000_quest_meetings_territories_site_codes.sql (rouvre les trois fuites).
DROP POLICY IF EXISTS "Quest access: meetings" ON public.rituals;
DROP POLICY IF EXISTS "Quest access: meeting occurrences" ON public.ritual_occurrences;
DROP POLICY IF EXISTS "Quest access: meeting attendees" ON public.ritual_attendees;
DROP POLICY IF EXISTS "Quest access: territories" ON public.quest_territories;
DROP FUNCTION IF EXISTS public.ritual_occurrence_quest_id(uuid);
DROP FUNCTION IF EXISTS public.ritual_quest_id(uuid);
DROP POLICY IF EXISTS "Anyone can read non-revoked site codes" ON public.site_codes;
CREATE POLICY "Anyone can read non-revoked site codes" ON public.site_codes FOR SELECT USING (revoked = false);
NOTIFY pgrst, 'reload schema';
