-- Test des compensations inscrites par la base (20270119670000_quest_compensation_server.sql).
--
-- Une quête avec un lead et une contributrice qui a deux contributions vérifiées (60 + 40). Le lead inscrit 70 : la
-- première contribution est compensée, la seconde partielle, deux lignes de compensation avec le bon contribution_id ;
-- la même demande rejouée n'inscrit rien de plus ; dépasser ce qui reste est refusé ; une personne étrangère ne peut
-- ni appeler la fonction ni écrire directement dans contribution_compensations.
--
-- Tout se passe dans une transaction annulée à la fin : rien n'est écrit. À lancer sur une base locale ou de
-- préproduction à jour des migrations :
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/quest_compensation_rls.sql

BEGIN;
INSERT INTO auth.users (id, email, aud, role) VALUES
  ('f7000000-0000-4000-8000-000000000001', 'test-lead@quest-compensation.test', 'authenticated', 'authenticated'),
  ('f7000000-0000-4000-8000-000000000002', 'test-contributrice@quest-compensation.test', 'authenticated', 'authenticated'),
  ('f7000000-0000-4000-8000-000000000003', 'test-etranger@quest-compensation.test', 'authenticated', 'authenticated');
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@quest-compensation.test'
ON CONFLICT DO NOTHING;
INSERT INTO public.quests (id, title, created_by_user_id, owner_type, owner_id, is_draft)
VALUES ('f7000000-0000-4000-8000-0000000000a1', 'Quête compensée', 'f7000000-0000-4000-8000-000000000001',
        'USER', 'f7000000-0000-4000-8000-000000000001', false);
-- Sans session : le déclencheur d'émission de $CTG ne fait rien.
INSERT INTO public.contribution_logs (id, user_id, quest_id, contribution_type, title, task_type, half_days, base_units, weight_factor, weighted_units, ip_licence, created_at)
VALUES ('f7000000-0000-4000-8000-0000000000c1', 'f7000000-0000-4000-8000-000000000002', 'f7000000-0000-4000-8000-0000000000a1', 'TIME', 'Première', 'general', 1, 1, 1, 1, 'CC-BY-SA', now() - interval '2 days'),
       ('f7000000-0000-4000-8000-0000000000c2', 'f7000000-0000-4000-8000-000000000002', 'f7000000-0000-4000-8000-0000000000a1', 'TIME', 'Seconde', 'general', 1, 1, 1, 1, 'CC-BY-SA', now() - interval '1 day');
UPDATE public.contribution_logs SET status = 'verified', fmv_value = 60, coins_compensated = 0 WHERE id = 'f7000000-0000-4000-8000-0000000000c1';
UPDATE public.contribution_logs SET status = 'verified', fmv_value = 40, coins_compensated = 0 WHERE id = 'f7000000-0000-4000-8000-0000000000c2';

SET LOCAL ROLE authenticated;
DO $$
DECLARE
  q constant uuid := 'f7000000-0000-4000-8000-0000000000a1';
  lead constant text := 'f7000000-0000-4000-8000-000000000001';
  contrib constant text := 'f7000000-0000-4000-8000-000000000002';
  stranger constant text := 'f7000000-0000-4000-8000-000000000003';
  req constant uuid := 'f7000000-0000-4000-8000-0000000000d1';
  r jsonb;
BEGIN
  -- Une personne étrangère : ni la fonction, ni l'écriture directe.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', stranger, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', stranger, true);
  BEGIN
    PERFORM public.record_quest_compensation(q, jsonb_build_array(jsonb_build_object('user_id', contrib, 'amount', 10)));
    RAISE EXCEPTION 'ÉCHEC : une personne étrangère inscrit une compensation';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO public.contribution_compensations (contribution_id, quest_id, user_id, amount_coins, compensated_by)
    VALUES ('f7000000-0000-4000-8000-0000000000c1', q, contrib::uuid, 10, stranger::uuid);
    RAISE EXCEPTION 'ÉCHEC : écriture directe dans contribution_compensations';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Le lead inscrit 70 : 60 sur la première, 10 sur la seconde.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', lead, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', lead, true);
  r := public.record_quest_compensation(q, jsonb_build_array(jsonb_build_object('user_id', contrib, 'amount', 70)), 'coins', 'EUR', 'Versement', req);
  IF (r->>'recorded')::int <> 2 OR (r->>'total')::numeric <> 70 THEN
    RAISE EXCEPTION 'ÉCHEC : résultat inattendu %', r;
  END IF;
  r := public.record_quest_compensation(q, jsonb_build_array(jsonb_build_object('user_id', contrib, 'amount', 70)), 'coins', 'EUR', 'Versement', req);
  IF NOT (r->>'already_done')::boolean THEN RAISE EXCEPTION 'ÉCHEC : la même demande est inscrite deux fois'; END IF;

  BEGIN
    PERFORM public.record_quest_compensation(q, jsonb_build_array(jsonb_build_object('user_id', contrib, 'amount', 31)));
    RAISE EXCEPTION 'ÉCHEC : plus que ce qui reste à compenser';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
END $$;
RESET ROLE;

DO $$
BEGIN
  IF (SELECT coins_compensated FROM public.contribution_logs WHERE id = 'f7000000-0000-4000-8000-0000000000c1') <> 60
     OR (SELECT compensation_status FROM public.contribution_logs WHERE id = 'f7000000-0000-4000-8000-0000000000c1') <> 'compensated'
     OR (SELECT coins_compensated FROM public.contribution_logs WHERE id = 'f7000000-0000-4000-8000-0000000000c2') <> 10
     OR (SELECT compensation_status FROM public.contribution_logs WHERE id = 'f7000000-0000-4000-8000-0000000000c2') <> 'partial' THEN
    RAISE EXCEPTION 'ÉCHEC : suivi des contributions incorrect';
  END IF;
  IF (SELECT count(*) FROM public.contribution_compensations WHERE quest_id = 'f7000000-0000-4000-8000-0000000000a1') <> 2
     OR EXISTS (SELECT 1 FROM public.contribution_compensations WHERE quest_id = 'f7000000-0000-4000-8000-0000000000a1'
                AND contribution_id NOT IN ('f7000000-0000-4000-8000-0000000000c1', 'f7000000-0000-4000-8000-0000000000c2')) THEN
    RAISE EXCEPTION 'ÉCHEC : compensations mal rattachées';
  END IF;
  IF (SELECT count(*) FROM public.activity_log WHERE action_type = 'ocu_distribution' AND target_id = 'f7000000-0000-4000-8000-0000000000a1') <> 1 THEN
    RAISE EXCEPTION 'ÉCHEC : distribution absente du journal ou inscrite deux fois';
  END IF;
  RAISE NOTICE 'OK : compensation répartie, demande unique, dépassement et étranger refusés, écriture directe fermée.';
END $$;

ROLLBACK;
