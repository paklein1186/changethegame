-- Annule 20270118210000 : le déclencheur redonne les XP sans condition ; rejouer 20270118120000 pour retirer le repère.
CREATE OR REPLACE FUNCTION public.xp_on_guild_join() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.grant_user_xp(NEW.user_id, 'GUILD_JOINED', 2, NULL, NULL, 'guild', NEW.guild_id::text);
  RETURN NEW;
END $$;
