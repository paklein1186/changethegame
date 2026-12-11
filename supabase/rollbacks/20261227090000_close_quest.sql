-- Retour en arrière de 20261227090000_close_quest.sql : la clôture repasse par le statut de la quête seulement.
DROP FUNCTION IF EXISTS public.close_quest(uuid, text);
NOTIFY pgrst, 'reload schema';
