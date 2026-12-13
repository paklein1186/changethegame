-- Secteurs de compétences (20270116210000_capability_sectors.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/capability_sectors.sql
-- Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
-- 1 la titulaire · 2 une autre personne
INSERT INTO auth.users (id, email, aud, role)
SELECT ('f8000000-0000-4000-8000-00000000000' || n)::uuid, 'p' || n || '@secteur.test', 'authenticated', 'authenticated' FROM generate_series(1, 2) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@secteur.test' ON CONFLICT DO NOTHING;
INSERT INTO public.topics (id, name, slug) VALUES ('f8000000-0000-4000-8000-0000000000e1', 'Secteur témoin', 'secteur-temoin');
INSERT INTO public.capabilities (id, owner_type, owner_id, label, category, status, source, sector_topic_id)
VALUES ('f8000000-0000-4000-8000-0000000000c1', 'profile', 'f8000000-0000-4000-8000-000000000001', 'Hydrologie témoin', 'SKILLS', 'confirmed', 'manual',
        'f8000000-0000-4000-8000-0000000000e1');

CREATE FUNCTION pg_temp.ask(n int, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', format('{"sub":"f8000000-0000-4000-8000-00000000000%s","role":"authenticated"}', n), true);
  SET LOCAL ROLE authenticated;
  BEGIN
    EXECUTE q INTO v_out;
  EXCEPTION WHEN OTHERS THEN v_out := SQLSTATE;
  END;
  RESET ROLE;
  RETURN v_out;
END $$;
CREATE FUNCTION pg_temp.expect(p_label text, p_got text, p_want text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_got IS DISTINCT FROM p_want THEN RAISE EXCEPTION 'ÉCHEC : % (attendu %, obtenu %)', p_label, p_want, p_got; END IF;
  RAISE NOTICE 'OK : %', p_label;
END $$;

SELECT pg_temp.expect('un secteur proposé n''est pas validé',
  pg_temp.ask(1, $q$SELECT sector_confirmed::text FROM capabilities WHERE id = 'f8000000-0000-4000-8000-0000000000c1'$q$), 'false');
SELECT pg_temp.expect('la titulaire valide son secteur',
  pg_temp.ask(1, $q$WITH u AS (UPDATE capabilities SET sector_confirmed = true WHERE id = 'f8000000-0000-4000-8000-0000000000c1' RETURNING 1) SELECT count(*)::text FROM u$q$), '1');
SELECT pg_temp.expect('une autre personne lit le secteur validé d''une compétence confirmée',
  pg_temp.ask(2, $q$SELECT sector_topic_id::text || ':' || sector_confirmed::text FROM capabilities WHERE id = 'f8000000-0000-4000-8000-0000000000c1'$q$),
  'f8000000-0000-4000-8000-0000000000e1:true');
SELECT pg_temp.expect('mais ne le change pas',
  pg_temp.ask(2, $q$WITH u AS (UPDATE capabilities SET sector_topic_id = NULL WHERE id = 'f8000000-0000-4000-8000-0000000000c1' RETURNING 1) SELECT count(*)::text FROM u$q$), '0');
SELECT pg_temp.expect('la date de classement du moteur reste illisible pour les comptes',
  pg_temp.ask(1, $q$SELECT sector_checked_at::text FROM capabilities WHERE id = 'f8000000-0000-4000-8000-0000000000c1'$q$), '42501');

ROLLBACK;
