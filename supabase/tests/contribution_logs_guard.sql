-- Test de la garde des contributions (20270119680000_contribution_logs_guard.sql).
--
-- La contributrice ne modifie plus sa contribution ni ne l'insère « vérifiée » ; elle déclare une contribution en
-- attente par submit_quest_contribution ; elle ne se vérifie pas elle-même ; un autre membre approuve (quorum 1) et la
-- contribution devient vérifiée ; la créatrice de la quête vérifie l'autre directement.
--
-- Tout se passe dans une transaction annulée à la fin : rien n'est écrit. À lancer sur une base locale ou de
-- préproduction à jour des migrations :
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/contribution_logs_guard.sql

BEGIN;
INSERT INTO auth.users (id, email, aud, role) VALUES
  ('f8000000-0000-4000-8000-000000000001', 'test-creatrice@contribution-guard.test', 'authenticated', 'authenticated'),
  ('f8000000-0000-4000-8000-000000000002', 'test-contributrice@contribution-guard.test', 'authenticated', 'authenticated'),
  ('f8000000-0000-4000-8000-000000000003', 'test-membre@contribution-guard.test', 'authenticated', 'authenticated');
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@contribution-guard.test'
ON CONFLICT DO NOTHING;
INSERT INTO public.quests (id, title, created_by_user_id, owner_type, owner_id, is_draft)
VALUES ('f8000000-0000-4000-8000-0000000000a1', 'Quête relue', 'f8000000-0000-4000-8000-000000000001',
        'USER', 'f8000000-0000-4000-8000-000000000001', false);
SELECT set_config('request.jwt.claims', '{"sub":"f8000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', 'f8000000-0000-4000-8000-000000000001', true);
SELECT public.set_quest_register_entry('f8000000-0000-4000-8000-0000000000a1', 'f8000000-0000-4000-8000-000000000002', 'contributeur');
SELECT public.set_quest_register_entry('f8000000-0000-4000-8000-0000000000a1', 'f8000000-0000-4000-8000-000000000003', 'contributeur');

SET LOCAL ROLE authenticated;
DO $$
DECLARE
  q constant uuid := 'f8000000-0000-4000-8000-0000000000a1';
  creatrice constant text := 'f8000000-0000-4000-8000-000000000001';
  contrib constant text := 'f8000000-0000-4000-8000-000000000002';
  membre constant text := 'f8000000-0000-4000-8000-000000000003';
  v_direct uuid;
  v_pending uuid;
  r jsonb;
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', contrib, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', contrib, true);

  BEGIN
    INSERT INTO public.contribution_logs (user_id, quest_id, contribution_type, title, status)
    VALUES (contrib::uuid, q, 'TIME', 'Auto-vérifiée', 'verified');
    RAISE EXCEPTION 'ÉCHEC : contribution insérée « vérifiée » par la personne elle-même';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  INSERT INTO public.contribution_logs (user_id, quest_id, contribution_type, title, task_type, half_days, base_units, weight_factor, weighted_units, ip_licence)
  VALUES (contrib::uuid, q, 'TIME', 'Directe', 'general', 1, 1, 1, 1, 'CC-BY-SA') RETURNING id INTO v_direct;

  BEGIN
    UPDATE public.contribution_logs SET status = 'verified', verified_by_user_id = contrib::uuid WHERE id = v_direct;
    RAISE EXCEPTION 'ÉCHEC : la personne modifie sa contribution';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  v_pending := public.submit_quest_contribution(jsonb_build_object('quest_id', q, 'contribution_type', 'TIME',
    'title', 'Déclarée', 'half_days', 1, 'status', 'verified', 'user_id', membre));
  IF (SELECT status::text FROM public.contribution_logs WHERE id = v_pending) <> 'pending'
     OR (SELECT user_id FROM public.contribution_logs WHERE id = v_pending) <> contrib::uuid THEN
    RAISE EXCEPTION 'ÉCHEC : la contribution déclarée n''est pas en attente au nom de l''appelante';
  END IF;

  BEGIN
    PERFORM public.verify_contribution(v_pending);
    RAISE EXCEPTION 'ÉCHEC : la personne vérifie sa propre contribution';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Un autre membre approuve : quorum 1 atteint.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', membre, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', membre, true);
  INSERT INTO public.contribution_review_votes (contribution_id, reviewer_user_id, vote) VALUES (v_pending, membre::uuid, 'approve');
  r := public.apply_contribution_review(v_pending);
  IF r->>'status' <> 'verified' THEN RAISE EXCEPTION 'ÉCHEC : quorum atteint, contribution non vérifiée (%)', r; END IF;

  -- La créatrice vérifie l'autre.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', creatrice, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', creatrice, true);
  r := public.verify_contribution(v_direct);
  IF r->>'status' <> 'verified' THEN RAISE EXCEPTION 'ÉCHEC : la créatrice ne vérifie pas'; END IF;

  RAISE NOTICE 'OK : ni auto-vérification ni modification, déclaration en attente, quorum et créatrice appliqués.';
END $$;
RESET ROLE;

ROLLBACK;
