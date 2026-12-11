-- Annule 20270110090000_home_pending_actions : la home ne lit plus « À traiter ».
DROP FUNCTION IF EXISTS public.home_pending_actions();
