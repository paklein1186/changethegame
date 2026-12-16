-- Annule supabase/migrations/20270119390000_topic_overview.sql : la vue d'ensemble n'affiche plus que ses compteurs.
DROP FUNCTION IF EXISTS public.topic_overview(uuid, integer);
NOTIFY pgrst, 'reload schema';
