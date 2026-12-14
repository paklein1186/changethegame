-- Test de leave_quest_task (20270117160000_leave_quest_task.sql) : rendre une tâche qu'on porte.
--
-- Une quête avec deux contributrices assignées à la même tâche, une personne hors tâche, une tâche faite et une
-- seconde quête close. On vérifie, sous l'identité de chacune : la seconde porteuse se retire sans toucher la
-- première ; la première se retire et la tâche reste dans la quête sans porteur ; personne ne retire une tâche
-- qu'elle ne porte pas ; une tâche faite ou une quête close ne se rendent pas.
--
-- Tout se passe dans une transaction annulée à la fin : rien n'est écrit. À lancer sur une base locale ou de
-- préproduction à jour des migrations :
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/leave_quest_task.sql

BEGIN;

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

SELECT set_config('request.jwt.claims', '{"sub":"d0000000-0000-4000-8000-000000000001"}', true);
INSERT INTO auth.users (id, email, aud, role) VALUES
  ('d0000000-0000-4000-8000-000000000001', 'test-lead@leave-task.test', 'authenticated', 'authenticated'),
  ('d0000000-0000-4000-8000-000000000002', 'test-porteuse1@leave-task.test', 'authenticated', 'authenticated'),
  ('d0000000-0000-4000-8000-000000000003', 'test-porteuse2@leave-task.test', 'authenticated', 'authenticated'),
  ('d0000000-0000-4000-8000-000000000004', 'test-hors@leave-task.test', 'authenticated', 'authenticated');
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@leave-task.test'
ON CONFLICT DO NOTHING;

INSERT INTO public.quests (id, title, created_by_user_id, owner_type, owner_id, is_draft) VALUES
  ('d0000000-0000-4000-8000-0000000000b1', 'Chantier de test (tâches)', 'd0000000-0000-4000-8000-000000000001',
   'USER', 'd0000000-0000-4000-8000-000000000001', false),
  ('d0000000-0000-4000-8000-0000000000b2', 'Chantier clos de test', 'd0000000-0000-4000-8000-000000000001',
   'USER', 'd0000000-0000-4000-8000-000000000001', false);
SELECT public.set_quest_register_entry(q, p, 'contributeur')
FROM (VALUES ('d0000000-0000-4000-8000-0000000000b1'::uuid), ('d0000000-0000-4000-8000-0000000000b2'::uuid)) AS qs(q),
     (VALUES ('d0000000-0000-4000-8000-000000000002'::uuid), ('d0000000-0000-4000-8000-000000000003'::uuid)) AS ps(p);

INSERT INTO public.quest_subtasks (id, quest_id, title, status, assignee_user_id, assignee_user_ids) VALUES
  ('d0000000-0000-4000-8000-0000000000c1', 'd0000000-0000-4000-8000-0000000000b1', 'Monter le stand', 'TODO',
   'd0000000-0000-4000-8000-000000000002', ARRAY['d0000000-0000-4000-8000-000000000002', 'd0000000-0000-4000-8000-000000000003']),
  ('d0000000-0000-4000-8000-0000000000c2', 'd0000000-0000-4000-8000-0000000000b1', 'Tâche faite', 'DONE',
   'd0000000-0000-4000-8000-000000000002', ARRAY['d0000000-0000-4000-8000-000000000002']),
  ('d0000000-0000-4000-8000-0000000000c3', 'd0000000-0000-4000-8000-0000000000b2', 'Tâche de la quête close', 'TODO',
   'd0000000-0000-4000-8000-000000000002', ARRAY['d0000000-0000-4000-8000-000000000002']);
-- La seconde quête se clôt (quests_class_and_closure date la clôture).
UPDATE public.quests SET status = 'COMPLETED' WHERE id = 'd0000000-0000-4000-8000-0000000000b2';

-- Personne ne rend une tâche qu'elle ne porte pas.
SELECT pg_temp.expect('une personne hors tâche ne retire personne',
  pg_temp.ask('d0000000-0000-4000-8000-000000000004', $q$SELECT public.leave_quest_task('d0000000-0000-4000-8000-0000000000c1')::text$q$), 'P0002');

-- La seconde porteuse se retire ; la première reste porteuse principale.
SELECT pg_temp.expect('la seconde porteuse se retire',
  pg_temp.ask('d0000000-0000-4000-8000-000000000003', $q$SELECT (public.leave_quest_task('d0000000-0000-4000-8000-0000000000c1')->>'remaining_assignees')$q$), '1');
SELECT pg_temp.expect('la première porteuse reste seule et principale',
  (SELECT assignee_user_ids::text || ' ' || assignee_user_id::text FROM public.quest_subtasks WHERE id = 'd0000000-0000-4000-8000-0000000000c1'),
  '{d0000000-0000-4000-8000-000000000002} d0000000-0000-4000-8000-000000000002');

-- La première se retire : la tâche reste dans la quête, sans porteur, dans son état.
SELECT pg_temp.expect('la première porteuse se retire',
  pg_temp.ask('d0000000-0000-4000-8000-000000000002', $q$SELECT (public.leave_quest_task('d0000000-0000-4000-8000-0000000000c1')->>'remaining_assignees')$q$), '0');
SELECT pg_temp.expect('la tâche reste sans porteur et à faire',
  (SELECT coalesce(array_length(assignee_user_ids, 1), 0)::text || ' ' || coalesce(assignee_user_id::text, 'aucun') || ' ' || status
   FROM public.quest_subtasks WHERE id = 'd0000000-0000-4000-8000-0000000000c1'),
  '0 aucun TODO');

-- Une tâche faite ne se rend pas ; une quête close ne s'écrit plus.
SELECT pg_temp.expect('une tâche faite ne se rend pas',
  pg_temp.ask('d0000000-0000-4000-8000-000000000002', $q$SELECT public.leave_quest_task('d0000000-0000-4000-8000-0000000000c2')::text$q$), '22023');
SELECT pg_temp.expect('une tâche de quête close ne se rend pas',
  pg_temp.ask('d0000000-0000-4000-8000-000000000002', $q$SELECT public.leave_quest_task('d0000000-0000-4000-8000-0000000000c3')::text$q$), '42501');

ROLLBACK;
