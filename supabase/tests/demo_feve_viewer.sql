-- Mode démo FEVE sans les admins (20270116220000_demo_feve_without_admins.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/demo_feve_viewer.sql
-- Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
-- 1 une superadmin · 2 un compte démo · 3 une personne ordinaire
INSERT INTO auth.users (id, email, aud, role) VALUES
  ('f6100000-0000-4000-8000-000000000001', 'admin@demo-viewer.test', 'authenticated', 'authenticated'),
  ('f6100000-0000-4000-8000-000000000002', 'demo+temoin@changethegame.xyz', 'authenticated', 'authenticated'),
  ('f6100000-0000-4000-8000-000000000003', 'membre@demo-viewer.test', 'authenticated', 'authenticated');
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.id::text LIKE 'f6100000-%' ON CONFLICT DO NOTHING;
INSERT INTO public.user_roles (user_id, role) VALUES ('f6100000-0000-4000-8000-000000000001', 'superadmin');

CREATE FUNCTION pg_temp.viewer(n int, email text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims',
    format('{"sub":"f6100000-0000-4000-8000-00000000000%s","role":"authenticated","email":"%s"}', n, email), true);
  SET LOCAL ROLE authenticated;
  SELECT public.is_demo_feve_viewer()::text INTO v_out;
  RESET ROLE;
  RETURN v_out;
END $$;
CREATE FUNCTION pg_temp.expect(p_label text, p_got text, p_want text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_got IS DISTINCT FROM p_want THEN RAISE EXCEPTION 'ÉCHEC : % (attendu %, obtenu %)', p_label, p_want, p_got; END IF;
  RAISE NOTICE 'OK : %', p_label;
END $$;

SELECT pg_temp.expect('une superadmin ne voit plus la démo (ni bandeau ni fiches fictives)',
  pg_temp.viewer(1, 'admin@demo-viewer.test'), 'false');
SELECT pg_temp.expect('un compte démo la voit toujours',
  pg_temp.viewer(2, 'demo+temoin@changethegame.xyz'), 'true');
SELECT pg_temp.expect('une personne ordinaire ne la voit pas',
  pg_temp.viewer(3, 'membre@demo-viewer.test'), 'false');

ROLLBACK;
