-- Test du journal écrit par la base (20270119660000_activity_log_writers.sql).
--
-- Une sous-tâche passée à « DONE » est inscrite au journal de la personne qui coche (le déclencheur comparait 'done'
-- et ne se déclenchait jamais) ; une distribution sans compensation enregistrée n'inscrit rien ; une personne
-- étrangère ne fait pas inscrire de sortie ni de financement.
--
-- Tout se passe dans une transaction annulée à la fin : rien n'est écrit. À lancer sur une base locale ou de
-- préproduction à jour des migrations :
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/activity_log_writers.sql

BEGIN;
INSERT INTO auth.users (id, email, aud, role) VALUES
  ('e0000000-0000-4000-8000-000000000001', 'test-lead@activity-log.test', 'authenticated', 'authenticated'),
  ('e0000000-0000-4000-8000-000000000002', 'test-etranger@activity-log.test', 'authenticated', 'authenticated');
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@activity-log.test'
ON CONFLICT DO NOTHING;
INSERT INTO public.quests (id, title, created_by_user_id, owner_type, owner_id, is_draft)
VALUES ('e0000000-0000-4000-8000-0000000000b1', 'Quête du journal', 'e0000000-0000-4000-8000-000000000001',
        'USER', 'e0000000-0000-4000-8000-000000000001', false);
INSERT INTO public.quest_subtasks (id, quest_id, title, status)
VALUES ('e0000000-0000-4000-8000-0000000000c1', 'e0000000-0000-4000-8000-0000000000b1', 'Tâche', 'TODO');

DO $$
DECLARE
  lead constant text := 'e0000000-0000-4000-8000-000000000001';
  stranger constant text := 'e0000000-0000-4000-8000-000000000002';
  q constant uuid := 'e0000000-0000-4000-8000-0000000000b1';
  t constant uuid := 'e0000000-0000-4000-8000-0000000000c1';
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', lead, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', lead, true);
  UPDATE public.quest_subtasks SET status = 'DONE' WHERE id = t;
  IF NOT EXISTS (SELECT 1 FROM public.activity_log WHERE actor_user_id = lead::uuid AND action_type = 'subtask_completed' AND target_id = t) THEN
    RAISE EXCEPTION 'ÉCHEC : sous-tâche « DONE » absente du journal';
  END IF;
  UPDATE public.quest_subtasks SET title = 'Tâche renommée' WHERE id = t;
  IF (SELECT count(*) FROM public.activity_log WHERE action_type = 'subtask_completed' AND target_id = t) <> 1 THEN
    RAISE EXCEPTION 'ÉCHEC : une tâche déjà faite est inscrite une deuxième fois';
  END IF;

  IF (public.log_compensation_distribution(q)->>'logged')::int <> 0 THEN
    RAISE EXCEPTION 'ÉCHEC : distribution inscrite sans compensation enregistrée';
  END IF;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', stranger, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', stranger, true);
  BEGIN
    PERFORM public.log_quest_funded(gen_random_uuid());
    RAISE EXCEPTION 'ÉCHEC : financement inscrit sans financement payé';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.log_contributor_exit(gen_random_uuid());
    RAISE EXCEPTION 'ÉCHEC : sortie inscrite sans sortie enregistrée';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  RAISE NOTICE 'OK : sous-tâche inscrite une fois, distribution vide ignorée, financement et sortie prouvés.';
END $$;

ROLLBACK;
