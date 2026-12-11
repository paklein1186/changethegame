-- Notifications ChangeTheGame demandées par le site partenaire (guild-quest-sync, action notify ; décision de PA du
-- 8/12) : chaque lundi, le site fait rappeler aux référent·es ce que le Pilote a repéré à valider. Une clé ne
-- notifie qu'une fois, même si l'appel est rejoué ou si la personne a effacé sa notification.
-- Écrite et lue par la fonction (clé de service) seulement.
-- Retour en arrière : supabase/rollbacks/20270101090000_site_sync_notifications.sql.
CREATE TABLE IF NOT EXISTS public.site_sync_notifications (
  guild_id uuid NOT NULL REFERENCES public.guilds(id) ON DELETE CASCADE,
  cle text NOT NULL CHECK (length(cle) BETWEEN 1 AND 200),
  user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (guild_id, cle)
);
ALTER TABLE public.site_sync_notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.site_sync_notifications FROM anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.site_sync_notifications TO service_role;
