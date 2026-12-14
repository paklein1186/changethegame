-- Un seul classement : les secteurs, avec une phrase par secteur (20270117110000_capability_sectors_only.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/capability_sector_notes.sql
-- Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
-- 1 la titulaire · 2 une autre personne
INSERT INTO auth.users (id, email, aud, role)
SELECT ('f9000000-0000-4000-8000-00000000000' || n)::uuid, 'p' || n || '@phrase.test', 'authenticated', 'authenticated' FROM generate_series(1, 2) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@phrase.test' ON CONFLICT DO NOTHING;
INSERT INTO public.topics (id, name, slug) VALUES
  ('f9000000-0000-4000-8000-0000000000e1', 'Secteur témoin', 'secteur-temoin-phrase'),
  ('f9000000-0000-4000-8000-0000000000e2', 'Autre secteur témoin', 'autre-secteur-temoin-phrase');
INSERT INTO public.capabilities (id, owner_type, owner_id, label, category, status, source, sector_topic_id, sector_confirmed)
VALUES ('f9000000-0000-4000-8000-0000000000c1', 'profile', 'f9000000-0000-4000-8000-000000000001', 'Hydrologie témoin', 'SKILLS', 'confirmed', 'manual',
        'f9000000-0000-4000-8000-0000000000e1', true);

CREATE FUNCTION pg_temp.ask(n int, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', format('{"sub":"f9000000-0000-4000-8000-00000000000%s","role":"authenticated"}', n), true);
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

-- L'assistant propose ; la proposition n'est lue que par la titulaire.
SELECT pg_temp.expect('l''assistant propose la phrase d''un secteur de la personne',
  pg_temp.ask(1, $q$SELECT propose_sector_note('f9000000-0000-4000-8000-0000000000e1', 'Je mesure l''eau des bassins versants.', 'I measure watershed water.')->>'status'$q$), 'proposed');
SELECT pg_temp.expect('pas pour un secteur où elle n''a aucune compétence',
  pg_temp.ask(1, $q$SELECT propose_sector_note('f9000000-0000-4000-8000-0000000000e2', 'Une phrase.')::text$q$), '22023');
SELECT pg_temp.expect('une autre personne ne lit pas une phrase proposée',
  pg_temp.ask(2, $q$SELECT count(*)::text FROM capability_sector_notes WHERE owner_id = 'f9000000-0000-4000-8000-000000000001'$q$), '0');
SELECT pg_temp.expect('personne n''écrit une proposition à la main',
  pg_temp.ask(1, $q$INSERT INTO capability_sector_notes (owner_type, owner_id, topic_id, description, status, source)
    VALUES ('profile', 'f9000000-0000-4000-8000-000000000001', 'f9000000-0000-4000-8000-0000000000e2', 'Une phrase.', 'proposed', 'assistant') RETURNING 'x'$q$), '42501');
SELECT pg_temp.expect('une autre personne ne valide pas la proposition',
  pg_temp.ask(2, $q$SELECT confirm_sector_note('profile', 'f9000000-0000-4000-8000-000000000001', 'f9000000-0000-4000-8000-0000000000e1')::text$q$), '42501');
SELECT pg_temp.expect('la titulaire la valide',
  pg_temp.ask(1, $q$SELECT confirm_sector_note('profile', 'f9000000-0000-4000-8000-000000000001', 'f9000000-0000-4000-8000-0000000000e1')::text$q$), '');
SELECT pg_temp.expect('une autre personne lit la phrase confirmée',
  pg_temp.ask(2, $q$SELECT description_i18n->>'en' FROM capability_sector_notes WHERE owner_id = 'f9000000-0000-4000-8000-000000000001'$q$), 'I measure watershed water.');
SELECT pg_temp.expect('mais ne la modifie pas',
  pg_temp.ask(2, $q$WITH u AS (UPDATE capability_sector_notes SET description = 'Volée' WHERE owner_id = 'f9000000-0000-4000-8000-000000000001' RETURNING 1) SELECT count(*)::text FROM u$q$), '0');
SELECT pg_temp.expect('une nouvelle proposition ne remplace pas une phrase confirmée',
  pg_temp.ask(1, $q$SELECT propose_sector_note('f9000000-0000-4000-8000-0000000000e1', 'Autre chose.')->>'skipped'$q$), 'true');
SELECT pg_temp.expect('la titulaire réécrit sa phrase',
  pg_temp.ask(1, $q$WITH u AS (UPDATE capability_sector_notes SET description = 'Je mesure et je partage.' WHERE owner_id = 'f9000000-0000-4000-8000-000000000001' RETURNING 1) SELECT count(*)::text FROM u$q$), '1');

-- Plus de domaines.
SELECT pg_temp.expect('proposer un domaine est refusé',
  pg_temp.ask(1, $q$SELECT propose_skill_domain('Domaine', 'Domain', ARRAY['f9000000-0000-4000-8000-0000000000c1']::uuid[])::text$q$), '0A000');
SELECT pg_temp.expect('ranger dans un domaine est refusé',
  pg_temp.ask(1, $q$SELECT group_capabilities(ARRAY['f9000000-0000-4000-8000-0000000000c1']::uuid[], 'Domaine')::text$q$), '0A000');
SELECT pg_temp.expect('aucun domaine actif ne reste',
  (SELECT count(*)::text FROM public.capabilities WHERE is_domain AND status <> 'dismissed'), '0');

ROLLBACK;
