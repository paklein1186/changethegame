-- Annule supabase/migrations/20270119420000_territorygame_scores.sql : le jeu /territorygame n'a plus de palmarès en ligne.
DROP FUNCTION IF EXISTS public.territorygame_top(integer, uuid);
DROP FUNCTION IF EXISTS public.territorygame_submit(uuid, text, text, text, integer, text, text);
DROP TABLE IF EXISTS public.territorygame_scores;
NOTIFY pgrst, 'reload schema';
