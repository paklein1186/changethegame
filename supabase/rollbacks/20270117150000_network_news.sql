DROP FUNCTION IF EXISTS public.network_news(text, uuid, integer, timestamptz, text[]);
NOTIFY pgrst, 'reload schema';
