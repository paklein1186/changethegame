-- Preuve, nuance ou nouveauté (20270117120000_skill_findings.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/skill_findings.sql
-- Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
-- 1 la titulaire · 2 une autre personne
INSERT INTO auth.users (id, email, aud, role)
SELECT ('fa000000-0000-4000-8000-00000000000' || n)::uuid, 'p' || n || '@preuve.test', 'authenticated', 'authenticated' FROM generate_series(1, 2) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@preuve.test' ON CONFLICT DO NOTHING;
INSERT INTO public.capabilities (id, owner_type, owner_id, label, category, status, source, description)
VALUES ('fa000000-0000-4000-8000-0000000000c1', 'profile', 'fa000000-0000-4000-8000-000000000001', 'Diagnostic territorial témoin', 'SKILLS', 'confirmed', 'manual', 'Ancienne description'),
       ('fa000000-0000-4000-8000-0000000000c2', 'profile', 'fa000000-0000-4000-8000-000000000002', 'Compétence d''une autre', 'SKILLS', 'confirmed', 'manual', NULL);

CREATE FUNCTION pg_temp.ask(n int, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', format('{"sub":"fa000000-0000-4000-8000-00000000000%s","role":"authenticated"}', n), true);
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

SELECT pg_temp.expect('« c''est X » garde une preuve, sans nouvelle compétence',
  pg_temp.ask(1, $q$SELECT jsonb_array_length(propose_my_skills('[{"match":"same","skill_id":"fa000000-0000-4000-8000-0000000000c1","label":"Territorial diagnosis","evidence":"Diagnostic de l''Auxerrois, 2027"}]', 'veille')->'proofs')::text$q$), '1');
SELECT pg_temp.expect('la même preuve n''est gardée qu''une fois',
  pg_temp.ask(1, $q$SELECT propose_my_skills('[{"match":"same","skill_id":"fa000000-0000-4000-8000-0000000000c1","label":"x","evidence":"diagnostic de l''auxerrois, 2027"}]', 'veille')->'skipped'->0->>'reason'$q$), 'proof_already_kept');
SELECT pg_temp.expect('aucune compétence ajoutée',
  (SELECT count(*)::text FROM capabilities WHERE owner_id = 'fa000000-0000-4000-8000-000000000001'), '1');
SELECT pg_temp.expect('pas de preuve sur la compétence d''une autre',
  pg_temp.ask(1, $q$SELECT propose_my_skills('[{"match":"same","skill_id":"fa000000-0000-4000-8000-0000000000c2","label":"x","evidence":"Une preuve"}]', 'veille')->'skipped'->0->>'reason'$q$), 'unknown_skill_id');
SELECT pg_temp.expect('une autre personne ne lit pas les preuves',
  pg_temp.ask(2, $q$SELECT count(*)::text FROM capability_findings$q$), '0');
SELECT pg_temp.expect('la titulaire les lit',
  pg_temp.ask(1, $q$SELECT count(*)::text FROM capability_findings$q$), '1');
SELECT pg_temp.expect('personne n''écrit une preuve à la main',
  pg_temp.ask(1, $q$INSERT INTO capability_findings (capability_id, owner_id, kind, line, origin)
    VALUES ('fa000000-0000-4000-8000-0000000000c1', 'fa000000-0000-4000-8000-000000000001', 'proof', 'À la main', 'veille') RETURNING 'x'$q$), '42501');

SELECT pg_temp.expect('« ça précise X » propose une description',
  pg_temp.ask(1, $q$SELECT jsonb_array_length(propose_my_skills('[{"match":"refines","skill_id":"fa000000-0000-4000-8000-0000000000c1","label":"x","description_fr":"Diagnostiquer un territoire et ses systèmes alimentaires.","description_en":"Diagnosing a territory and its food systems."}]', 'conversation')->'nuances')::text$q$), '1');
SELECT pg_temp.expect('la description ne change pas avant validation',
  (SELECT description FROM capabilities WHERE id = 'fa000000-0000-4000-8000-0000000000c1'), 'Ancienne description');
SELECT pg_temp.expect('une autre personne ne valide pas la nuance',
  pg_temp.ask(2, $q$SELECT accept_skill_nuance((SELECT id FROM capability_findings WHERE kind = 'nuance' LIMIT 1))::text$q$), '42501');
SELECT pg_temp.expect('la titulaire la valide',
  pg_temp.ask(1, $q$SELECT accept_skill_nuance((SELECT id FROM capability_findings WHERE kind = 'nuance' LIMIT 1))::text$q$), '');
SELECT pg_temp.expect('la description est remplacée, dans les deux langues',
  (SELECT description || ' | ' || (description_i18n->>'en') FROM capabilities WHERE id = 'fa000000-0000-4000-8000-0000000000c1'),
  'Diagnostiquer un territoire et ses systèmes alimentaires. | Diagnosing a territory and its food systems.');

SELECT pg_temp.expect('« c''est nouveau » arrive à confirmer, avec sa première preuve',
  pg_temp.ask(1, $q$SELECT jsonb_array_length(propose_my_skills('[{"match":"new","label":"Hydrologie","label_fr":"Hydrologie","label_en":"Hydrology","evidence":"Étude des bassins, 2027"}]', 'veille')->'added')::text$q$), '1');
SELECT pg_temp.expect('nouvelle compétence à confirmer, une preuve de plus',
  (SELECT status || ':' || (SELECT count(*) FROM capability_findings f WHERE f.capability_id = c.id)::text FROM capabilities c
   WHERE owner_id = 'fa000000-0000-4000-8000-000000000001' AND label = 'Hydrologie'), 'inferred:1');
SELECT pg_temp.expect('un nom déjà présent est refusé, avec son id',
  pg_temp.ask(1, $q$SELECT propose_my_skills('[{"label":"Diagnostic territorial témoin"}]', 'cv')->'skipped'->0->>'skill_id'$q$), 'fa000000-0000-4000-8000-0000000000c1');

ROLLBACK;
