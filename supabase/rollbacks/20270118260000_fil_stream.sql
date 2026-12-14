-- Annule 20270118260000_fil_stream.sql : le Fil ne lit plus fil_stream (remettre aussi l'ancien FeedHub.tsx).
DROP FUNCTION IF EXISTS public.fil_stream(text, text[], integer, timestamptz, text, text, uuid[], uuid[], text, text);
DROP FUNCTION IF EXISTS public.fil_activity_target(text, text, text, jsonb, uuid);
DROP FUNCTION IF EXISTS public.fil_place(text, text);
DROP FUNCTION IF EXISTS public.fil_entity_tagged(text, text, uuid[], uuid[]);
DROP FUNCTION IF EXISTS public.fil_search_ok(text, uuid, text);
DROP FUNCTION IF EXISTS public.fil_before(timestamptz, text, timestamptz, text);
DROP FUNCTION IF EXISTS public.fil_uuid(text);
NOTIFY pgrst, 'reload schema';
