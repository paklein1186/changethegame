-- Fusion des compétences (20270115140000_capability_merge.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/capability_merge.sql
-- Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
INSERT INTO auth.users (id, email, aud, role) VALUES
  ('f9d00000-0000-4000-8000-000000000001', 'titulaire@fusion.test', 'authenticated', 'authenticated'),
  ('f9d00000-0000-4000-8000-000000000002', 'autre@fusion.test', 'authenticated', 'authenticated');
INSERT INTO public.profiles (user_id, name) VALUES
  ('f9d00000-0000-4000-8000-000000000001', 'titulaire'), ('f9d00000-0000-4000-8000-000000000002', 'autre')
ON CONFLICT DO NOTHING;
INSERT INTO public.capabilities (id, owner_type, owner_id, label, category, source, status, confidence, evidence) VALUES
  ('f9d00000-0000-4000-8000-0000000000c1', 'profile', 'f9d00000-0000-4000-8000-000000000001', 'Collaborative governance design', 'SKILLS', 'inferred', 'confirmed', 0.9,
   '[{"kind": "quest", "title": "Quête A", "url": "/quests/a"}]'),
  ('f9d00000-0000-4000-8000-0000000000c2', 'profile', 'f9d00000-0000-4000-8000-000000000001', 'Collaborative governance model design', 'SKILLS', 'inferred', 'confirmed', 0.9,
   '[{"kind": "task", "title": "Tâche B", "url": null}]'),
  ('f9d00000-0000-4000-8000-0000000000c9', 'profile', 'f9d00000-0000-4000-8000-000000000002', 'Comptabilité', 'SKILLS', 'manual', 'confirmed', 0.7, '[]');

CREATE FUNCTION pg_temp.ask(p_user text, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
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

SELECT pg_temp.expect('chaque compétence confirmée a son service',
  (SELECT count(*)::text FROM public.services WHERE source_capability_id IN ('f9d00000-0000-4000-8000-0000000000c1', 'f9d00000-0000-4000-8000-0000000000c2') AND is_active), '2');
SELECT pg_temp.expect('un autre ne fusionne pas mes compétences',
  pg_temp.ask('f9d00000-0000-4000-8000-000000000002', $q$SELECT public.merge_capabilities('f9d00000-0000-4000-8000-0000000000c1', ARRAY['f9d00000-0000-4000-8000-0000000000c2']::uuid[])::text$q$), '42501');
SELECT pg_temp.expect('on ne fusionne pas la compétence de quelqu''un d''autre dans la sienne',
  pg_temp.ask('f9d00000-0000-4000-8000-000000000001', $q$SELECT public.merge_capabilities('f9d00000-0000-4000-8000-0000000000c1', ARRAY['f9d00000-0000-4000-8000-0000000000c9']::uuid[])::text$q$), '22023');
SELECT pg_temp.expect('la titulaire fusionne',
  pg_temp.ask('f9d00000-0000-4000-8000-000000000001', $q$SELECT public.merge_capabilities('f9d00000-0000-4000-8000-0000000000c1', ARRAY['f9d00000-0000-4000-8000-0000000000c2']::uuid[])::text$q$), '1');
SELECT pg_temp.expect('la fusionnée est écartée et pointe vers celle gardée',
  (SELECT status || ':' || merged_into::text FROM public.capabilities WHERE id = 'f9d00000-0000-4000-8000-0000000000c2'), 'dismissed:f9d00000-0000-4000-8000-0000000000c1');
SELECT pg_temp.expect('son service est en pause, pas supprimé',
  (SELECT (is_active, is_deleted)::text FROM public.services WHERE source_capability_id = 'f9d00000-0000-4000-8000-0000000000c2'), '(f,f)');
SELECT pg_temp.expect('la gardée reprend ses preuves',
  (SELECT (evidence @> '[{"title": "Tâche B"}]')::text FROM public.capabilities WHERE id = 'f9d00000-0000-4000-8000-0000000000c1'), 'true');
SELECT pg_temp.expect('la gardée reste un service actif',
  (SELECT is_active::text FROM public.services WHERE source_capability_id = 'f9d00000-0000-4000-8000-0000000000c1'), 'true');
SELECT pg_temp.expect('défaire la fusion relance le service',
  pg_temp.ask('f9d00000-0000-4000-8000-000000000001', $q$SELECT public.unmerge_capability('f9d00000-0000-4000-8000-0000000000c2')::text$q$)
  || (SELECT is_active::text FROM public.services WHERE source_capability_id = 'f9d00000-0000-4000-8000-0000000000c2'), 'true');

SELECT 'Tous les contrôles de la fusion des compétences sont passés' AS resultat;
ROLLBACK;
