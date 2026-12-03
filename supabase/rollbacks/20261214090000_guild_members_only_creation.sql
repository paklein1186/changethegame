-- Retour en arrière de 20261214090000_guild_members_only_creation.sql, à lancer à la main.
-- Les cases members_only_quests et members_only_events redeviennent sans effet dans la base ; les données ne changent pas.
DROP TRIGGER IF EXISTS quests_guild_members_only ON public.quests;
DROP TRIGGER IF EXISTS guild_events_members_only ON public.guild_events;
DROP FUNCTION IF EXISTS public.enforce_guild_members_only_creation();
DROP FUNCTION IF EXISTS public.guild_members_only_allows(uuid, uuid, text);
NOTIFY pgrst, 'reload schema';
