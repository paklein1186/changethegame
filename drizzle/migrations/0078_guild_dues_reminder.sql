-- Création de guilde rapide (proposition validée par PA le 2026-12-04) : on crée avec un nom seul, la cotisation se
-- décide ensuite. Une guilde sans règle de cotisation est relancée 7 jours après sa création, puis tous les 30 jours,
-- jusqu'à ce qu'un admin choisisse : pas de cotisation, en euros ou en Coins. Une guilde sans cotisation reste ouverte
-- et participative ; la relance ne bloque rien.
-- dues_reminder_at : prochaine relance ; vide = rien à relancer (choix fait, ou guilde créée avant cette migration).

ALTER TABLE public.guilds ADD COLUMN IF NOT EXISTS dues_reminder_at timestamptz;

-- Nouvelle guilde sans cotisation : première relance à J+7. Choisir les euros ou les Coins arrête les relances ;
-- « pas de cotisation » les arrête aussi, en vidant la colonne depuis l'écran (les admins peuvent modifier leur guilde).
CREATE OR REPLACE FUNCTION public.schedule_guild_dues_reminder()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF coalesce(NEW.euro_membership_enabled, false) OR coalesce(NEW.enable_membership, false) THEN
    NEW.dues_reminder_at := NULL;
  ELSIF TG_OP = 'INSERT' THEN
    NEW.dues_reminder_at := now() + interval '7 days';
  ELSIF NEW.dues_reminder_at IS NOT NULL AND OLD.dues_reminder_at IS NULL
        AND coalesce(auth.role(), '') IN ('authenticated', 'anon') THEN
    -- Une fois le choix fait, l'écran ne relance pas la relance.
    NEW.dues_reminder_at := NULL;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_schedule_guild_dues_reminder ON public.guilds;
CREATE TRIGGER trg_schedule_guild_dues_reminder
  BEFORE INSERT OR UPDATE OF euro_membership_enabled, enable_membership, dues_reminder_at ON public.guilds
  FOR EACH ROW EXECUTE FUNCTION public.schedule_guild_dues_reminder();

-- Appelée chaque jour par pg_cron. Renvoie le nombre de guildes relancées.
CREATE OR REPLACE FUNCTION public.remind_guild_dues_choice()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  g record;
  n integer := 0;
BEGIN
  FOR g IN
    SELECT id, name FROM guilds
    WHERE dues_reminder_at IS NOT NULL AND dues_reminder_at <= now() AND NOT coalesce(is_deleted, false)
      AND NOT coalesce(euro_membership_enabled, false) AND NOT coalesce(enable_membership, false)
  LOOP
    PERFORM public.notify_guild_deciders(g.id, NULL, 'GUILD_DUES_REMINDER',
      'Cotisation de ' || g.name || ' : à décider',
      'Votre guilde n''a pas encore de règle de cotisation. Choisissez : pas de cotisation, en euros ou en Coins. '
        || 'Sans cotisation, elle reste ouverte et participative ; ce rappel s''arrête dès votre choix.',
      '/guilds/' || g.id || '/settings?tab=membership');
    UPDATE guilds SET dues_reminder_at = now() + interval '30 days' WHERE id = g.id;
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.remind_guild_dues_choice() FROM PUBLIC, anon, authenticated;

-- pg_cron est déjà installé : CREATE EXTENSION IF NOT EXISTS pg_cron retiré à l'application (il déclenchait une erreur de droits).
DO $$
BEGIN
  PERFORM cron.unschedule('guild-dues-reminder-daily');
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;
SELECT cron.schedule('guild-dues-reminder-daily', '0 8 * * *', $cron$SELECT public.remind_guild_dues_choice();$cron$);
