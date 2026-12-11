-- Notifications : supprimer toute politique d'insertion restante, quel que soit son nom.
--
-- La barrière (20270113100000_notifications_send_barrier.sql) supprimait les trois
-- politiques d'insertion connues de supabase/migrations. Mais le 18/11, une migration
-- appliquée par Lovable (drizzle/migrations/0003) avait remplacé l'une d'elles par
-- « Signed-in users can create notifications » (WITH CHECK auth.uid() IS NOT NULL) :
-- tout compte connecté pouvait toujours écrire n'importe quoi chez n'importe qui.
-- Les écrans passent par send_notifications ; les déclencheurs et fonctions
-- SECURITY DEFINER et les fonctions edge (clé de service) n'ont pas besoin de politique.
-- Lecture et mise à jour de ses propres notifications gardent leurs politiques.
DO $$
DECLARE
  p record;
  v_all text;
BEGIN
  -- Une politique FOR ALL donnerait aussi l'insertion, mais peut porter la lecture :
  -- on s'arrête pour la regarder plutôt que de couper l'accès à ses notifications.
  SELECT string_agg(policyname, ', ') INTO v_all FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'notifications' AND cmd = 'ALL';
  IF v_all IS NOT NULL THEN
    RAISE EXCEPTION 'ARRÊT : politique FOR ALL sur notifications (%), à examiner avant de continuer', v_all;
  END IF;
  FOR p IN
    SELECT policyname FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'notifications' AND cmd = 'INSERT'
  LOOP
    EXECUTE format('DROP POLICY %I ON public.notifications', p.policyname);
    RAISE NOTICE 'Politique supprimée : %', p.policyname;
  END LOOP;
END $$;
