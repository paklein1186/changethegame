-- Propositions de l'assistant (20270115150000_assistant_proposals.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/assistant_proposals.sql
-- Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
INSERT INTO auth.users (id, email, aud, role) VALUES
  ('f9e00000-0000-4000-8000-000000000001', 'lead@assistant.test', 'authenticated', 'authenticated'),
  ('f9e00000-0000-4000-8000-000000000002', 'membre@assistant.test', 'authenticated', 'authenticated'),
  ('f9e00000-0000-4000-8000-000000000003', 'passant@assistant.test', 'authenticated', 'authenticated');
INSERT INTO public.profiles (user_id, name) VALUES
  ('f9e00000-0000-4000-8000-000000000001', 'lead'), ('f9e00000-0000-4000-8000-000000000002', 'membre'),
  ('f9e00000-0000-4000-8000-000000000003', 'passant')
ON CONFLICT DO NOTHING;
INSERT INTO public.quests (id, title, created_by_user_id, access_mode, entry_mode)
VALUES ('f9e00000-0000-4000-8000-0000000000a1', 'Quête assistant', 'f9e00000-0000-4000-8000-000000000001', 'public', 'ouvert');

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

SELECT pg_temp.expect('le responsable propose un besoin, une nouvelle et une tâche',
  pg_temp.ask('f9e00000-0000-4000-8000-000000000001', $q$SELECT jsonb_array_length(public.save_assistant_proposals('f9e00000-0000-4000-8000-0000000000a1', '[
      {"kind": "besoin", "title": "Animateur nature", "category": "SKILLS", "source": "https://exemple.org/projet"},
      {"kind": "nouvelle", "title": "Subvention obtenue", "description": "La région finance la deuxième année."},
      {"kind": "tache", "title": "Réserver la salle"}]'::jsonb, 'veille', 'Claude')->'saved')::text$q$), '3');
SELECT pg_temp.expect('la même proposition n''est pas répétée',
  pg_temp.ask('f9e00000-0000-4000-8000-000000000001', $q$SELECT (r->'skipped'->0->>'reason') FROM (SELECT public.save_assistant_proposals('f9e00000-0000-4000-8000-0000000000a1', '[{"kind": "besoin", "title": "animateur nature"}]'::jsonb) AS r) x$q$), 'déjà proposé');
SELECT pg_temp.expect('un type inconnu est ignoré',
  pg_temp.ask('f9e00000-0000-4000-8000-000000000001', $q$SELECT (r->'skipped'->0->>'reason') FROM (SELECT public.save_assistant_proposals('f9e00000-0000-4000-8000-0000000000a1', '[{"kind": "guilde", "title": "Nouvelle guilde"}]'::jsonb) AS r) x$q$), 'type inconnu');

SELECT pg_temp.expect('un membre rejoint la quête',
  pg_temp.ask('f9e00000-0000-4000-8000-000000000002', $q$SELECT public.join_quest('f9e00000-0000-4000-8000-0000000000a1', NULL, 'Aider')->>'etat'$q$), 'membre');
SELECT pg_temp.expect('un membre ne propose pas de besoin',
  pg_temp.ask('f9e00000-0000-4000-8000-000000000002', $q$SELECT (r->'skipped'->0->>'reason') FROM (SELECT public.save_assistant_proposals('f9e00000-0000-4000-8000-0000000000a1', '[{"kind": "besoin", "title": "Un tracteur"}]'::jsonb) AS r) x$q$), 'seuls les responsables de la quête ajoutent ses besoins');
SELECT pg_temp.expect('un membre propose une ressource',
  pg_temp.ask('f9e00000-0000-4000-8000-000000000002', $q$SELECT jsonb_array_length(public.save_assistant_proposals('f9e00000-0000-4000-8000-0000000000a1', '[{"kind": "ressource", "title": "Une remorque", "resource_kind": "materiel"}]'::jsonb)->'saved')::text$q$), '1');
SELECT pg_temp.expect('un passant ne propose pas de ressource',
  pg_temp.ask('f9e00000-0000-4000-8000-000000000003', $q$SELECT (r->'skipped'->0->>'reason') FROM (SELECT public.save_assistant_proposals('f9e00000-0000-4000-8000-0000000000a1', '[{"kind": "ressource", "title": "Un vélo"}]'::jsonb) AS r) x$q$), 'rejoignez d''abord la quête');

SELECT pg_temp.expect('chacun ne lit que ses propositions',
  pg_temp.ask('f9e00000-0000-4000-8000-000000000002', $q$SELECT count(*)::text FROM public.assistant_proposals$q$), '1');
SELECT pg_temp.expect('personne n''écrit une proposition directement',
  pg_temp.ask('f9e00000-0000-4000-8000-000000000003', $q$INSERT INTO public.assistant_proposals (quest_id, kind, payload) VALUES ('f9e00000-0000-4000-8000-0000000000a1', 'besoin', '{"title": "x"}') RETURNING 'ok'$q$), '42501');
SELECT pg_temp.expect('« À traiter » compte les propositions du responsable',
  pg_temp.ask('f9e00000-0000-4000-8000-000000000001', $q$SELECT total::text FROM public.home_pending_actions() WHERE kind = 'assistant_proposal'$q$), '3');
SELECT pg_temp.expect('écarter une proposition',
  pg_temp.ask('f9e00000-0000-4000-8000-000000000001', $q$WITH u AS (UPDATE public.assistant_proposals SET status = 'dismissed' WHERE payload->>'title' = 'Réserver la salle' RETURNING decided_at IS NOT NULL AS d) SELECT d::text FROM u$q$), 'true');
SELECT pg_temp.expect('une proposition écartée ne redevient pas à traiter',
  pg_temp.ask('f9e00000-0000-4000-8000-000000000001', $q$UPDATE public.assistant_proposals SET status = 'pending', decided_at = NULL WHERE payload->>'title' = 'Réserver la salle' RETURNING 'ok'$q$), '22023');
SELECT pg_temp.expect('mode automatique : seulement des types connus',
  pg_temp.ask('f9e00000-0000-4000-8000-000000000001', $q$INSERT INTO public.assistant_settings (user_id, auto_kinds) VALUES ('f9e00000-0000-4000-8000-000000000001', ARRAY['nouvelle', 'guilde']) RETURNING 'ok'$q$), '23514');

SELECT 'Tous les contrôles des propositions de l''assistant sont passés' AS resultat;
ROLLBACK;
