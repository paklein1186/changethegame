-- Lecture publique des territoires (20270119450000_territories_public_non_deleted.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/territories_public_read.sql
-- Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
INSERT INTO auth.users (id, email, aud, role) VALUES
  ('f9c00000-0000-4000-8000-000000000001', 'createur@territoires.test', 'authenticated', 'authenticated'),
  ('f9c00000-0000-4000-8000-000000000002', 'lecteur@territoires.test', 'authenticated', 'authenticated'),
  ('f9c00000-0000-4000-8000-000000000003', 'admin@territoires.test', 'authenticated', 'authenticated');
INSERT INTO public.profiles (user_id, name) VALUES
  ('f9c00000-0000-4000-8000-000000000001', 'Créatrice'),
  ('f9c00000-0000-4000-8000-000000000002', 'Lecteur'),
  ('f9c00000-0000-4000-8000-000000000003', 'Admin')
ON CONFLICT DO NOTHING;
INSERT INTO public.user_roles (user_id, role) VALUES
  ('f9c00000-0000-4000-8000-000000000003', 'admin');
INSERT INTO public.territories (id, name, created_by_user_id, is_deleted) VALUES
  ('f9c00000-0000-4000-8000-0000000000a1', 'Territoire actif (test)', 'f9c00000-0000-4000-8000-000000000001', false),
  ('f9c00000-0000-4000-8000-0000000000a2', 'Territoire supprimé (test)', 'f9c00000-0000-4000-8000-000000000001', true);

CREATE FUNCTION pg_temp.ask(p_user text, q text, p_role text DEFAULT 'authenticated') RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', CASE WHEN p_user IS NULL THEN json_build_object('role', p_role)::text
    ELSE json_build_object('sub', p_user, 'role', p_role)::text END, true);
  EXECUTE format('SET LOCAL ROLE %I', p_role);
  BEGIN EXECUTE q INTO v_out; EXCEPTION WHEN OTHERS THEN v_out := SQLSTATE; END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  RETURN v_out;
END $$;
CREATE FUNCTION pg_temp.expect(p_label text, p_got text, p_want text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_got IS DISTINCT FROM p_want THEN RAISE EXCEPTION 'ÉCHEC : % (attendu %, obtenu %)', p_label, p_want, p_got; END IF;
  RAISE NOTICE 'OK : %', p_label;
END $$;

SELECT pg_temp.expect('un visiteur voit le territoire actif',
  pg_temp.ask(NULL, $q$SELECT count(*)::text FROM public.territories WHERE id = 'f9c00000-0000-4000-8000-0000000000a1'$q$, 'anon'), '1');
SELECT pg_temp.expect('un visiteur ne voit pas le territoire supprimé',
  pg_temp.ask(NULL, $q$SELECT count(*)::text FROM public.territories WHERE id = 'f9c00000-0000-4000-8000-0000000000a2'$q$, 'anon'), '0');
SELECT pg_temp.expect('un autre compte voit le territoire actif',
  pg_temp.ask('f9c00000-0000-4000-8000-000000000002', $q$SELECT count(*)::text FROM public.territories WHERE id = 'f9c00000-0000-4000-8000-0000000000a1'$q$), '1');
SELECT pg_temp.expect('un autre compte ne voit pas le territoire supprimé',
  pg_temp.ask('f9c00000-0000-4000-8000-000000000002', $q$SELECT count(*)::text FROM public.territories WHERE id = 'f9c00000-0000-4000-8000-0000000000a2'$q$), '0');
SELECT pg_temp.expect('le créateur relit son territoire supprimé',
  pg_temp.ask('f9c00000-0000-4000-8000-000000000001', $q$SELECT count(*)::text FROM public.territories WHERE id = 'f9c00000-0000-4000-8000-0000000000a2'$q$), '1');
SELECT pg_temp.expect('un administrateur relit le territoire supprimé',
  pg_temp.ask('f9c00000-0000-4000-8000-000000000003', $q$SELECT count(*)::text FROM public.territories WHERE id = 'f9c00000-0000-4000-8000-0000000000a2'$q$), '1');

SELECT 'Tous les contrôles de lecture publique des territoires sont passés' AS resultat;
ROLLBACK;
