-- Retour en arrière de 20261214090000_guild_member_places.sql.
DROP FUNCTION IF EXISTS public.guild_member_places(uuid);
NOTIFY pgrst, 'reload schema';
