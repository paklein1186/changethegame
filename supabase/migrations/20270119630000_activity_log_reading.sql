-- Journal d'activité (activity_log) : fin de la lecture de tout par toute personne connectée (signalé par la PR 342).
--
-- Avant : la règle « Signed-in users can read activity log » (journal Drizzle 0003) ouvrait chaque ligne et chaque
-- colonne à tout compte. On y lisait notamment :
--   * target_name, l'extrait écrit au moment de l'action : titres de quêtes cachées ou en brouillon, noms de guildes
--     sur invitation, 80 premiers caractères des publications (salons et murs de membres compris), titres des
--     sous-tâches internes ;
--   * metadata : l'e-mail et le lien d'invitation des invitations envoyées sans fournisseur d'e-mail
--     (INVITE_EMAIL_SENT), les montants des distributions de quête, les envois d'e-mails de bienvenue.
--
-- Après :
--   * chacun lit ses propres lignes, en entier, par my_activity_history() (Réglages › Historique) ;
--   * les lignes des autres ne se lisent que pour les interactions que le Fil montre déjà (arrivées, abonnements,
--     votes, commentaires, inscriptions, mises en avant, financements), sans target_name : le Fil relit chaque cible
--     avec les droits de la personne (fil_activity_target) et n'a jamais lu cet extrait ;
--   * les admins plateforme gardent leur règle « Admins can manage activity log ».
-- Les fonctions serveur (clé de service) et les fonctions SECURITY DEFINER ne sont pas concernées.
--
-- Règles et droits seulement : aucune colonne, aucun index, aucune donnée touchée. CREATE POLICY prend un verrou
-- bref sur la table ; lock_timeout le borne à 5 s (en cas d'échec, relancer simplement).
-- Retour arrière : supabase/rollbacks/20270119630000_activity_log_reading.sql.
SET LOCAL lock_timeout = '5s';

DROP POLICY IF EXISTS "Activity log is publicly readable" ON public.activity_log;
DROP POLICY IF EXISTS "Signed-in users can read activity log" ON public.activity_log;
DROP POLICY IF EXISTS "Activity log: own rows and public interactions" ON public.activity_log;
CREATE POLICY "Activity log: own rows and public interactions" ON public.activity_log
  FOR SELECT TO authenticated
  USING (
    actor_user_id = (SELECT auth.uid())
    OR action_type IN ('guild_joined', 'company_joined', 'pod_joined', 'quest_joined', 'quest_highlighted',
                       'followed', 'post_upvoted', 'comment_created', 'course_enrolled', 'event_registered', 'quest_funded')
  );

-- target_name n'est plus lisible directement : ni le Fil, ni la chronologie d'une quête, ni le profil n'en ont besoin.
REVOKE SELECT ON public.activity_log FROM anon, authenticated;
GRANT SELECT (id, actor_user_id, action_type, target_type, target_id, metadata, created_at) ON public.activity_log TO authenticated;

-- Son propre historique, en entier (Réglages › Historique d'activité).
CREATE OR REPLACE FUNCTION public.my_activity_history(p_limit integer DEFAULT 200)
RETURNS TABLE (id uuid, action_type text, target_type text, target_id text, target_name text, metadata jsonb, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT a.id, a.action_type, a.target_type, a.target_id, a.target_name, a.metadata, a.created_at
  FROM activity_log a
  WHERE a.actor_user_id = auth.uid()
  ORDER BY a.created_at DESC
  LIMIT least(greatest(coalesce(p_limit, 200), 1), 500)
$$;
REVOKE ALL ON FUNCTION public.my_activity_history(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_activity_history(integer) TO authenticated;
