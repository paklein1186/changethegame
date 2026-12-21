DROP FUNCTION IF EXISTS public.territorygame_funnel(integer);
DROP FUNCTION IF EXISTS public.territorygame_track(uuid, text, text, text, text, integer, text);
DROP TABLE IF EXISTS public.territorygame_events;
NOTIFY pgrst, 'reload schema';
