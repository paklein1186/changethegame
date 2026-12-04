-- Retour en arrière de 20261220090000_guild_dues_reminder.sql.
DO $$
BEGIN
  PERFORM cron.unschedule('guild-dues-reminder-daily');
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;
DROP FUNCTION IF EXISTS public.remind_guild_dues_choice();
DROP TRIGGER IF EXISTS trg_schedule_guild_dues_reminder ON public.guilds;
DROP FUNCTION IF EXISTS public.schedule_guild_dues_reminder();
ALTER TABLE public.guilds DROP COLUMN IF EXISTS dues_reminder_at;
