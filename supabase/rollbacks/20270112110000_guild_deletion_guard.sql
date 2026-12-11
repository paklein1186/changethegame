-- Annule 20270112110000_guild_deletion_guard.sql
DROP TRIGGER IF EXISTS guard_guild_deletion ON public.guilds;
DROP FUNCTION IF EXISTS public.guard_guild_deletion();
