-- Paiement des agents (20270119280000_agent_payments.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/agent_payments_rls.sql
-- À lancer sur une base locale ou de préproduction. Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
-- 1 créateur · 2 payeur · 3 payeur sans solde
INSERT INTO auth.users (id, email, aud, role)
SELECT ('f9700000-0000-4000-8000-00000000000' || n)::uuid, 'a' || n || '@agents.test', 'authenticated', 'authenticated' FROM generate_series(1, 3) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@agents.test' ON CONFLICT DO NOTHING;
UPDATE public.profiles SET credits_balance = 100, coins_balance = 0 WHERE user_id = 'f9700000-0000-4000-8000-000000000002';
UPDATE public.profiles SET credits_balance = 0, coins_balance = 0 WHERE user_id IN ('f9700000-0000-4000-8000-000000000001', 'f9700000-0000-4000-8000-000000000003');
-- Agent payant en crédits (10 par message, 20 pour l'engager) ; agent payant en Coins (3 par message, engagement gratuit).
INSERT INTO public.agents (id, name, system_prompt, creator_user_id, cost_per_use, hire_price, billing_currency, is_published)
VALUES ('f9710000-0000-4000-8000-000000000001', 'Agent crédits', 'x', 'f9700000-0000-4000-8000-000000000001', 10, 20, 'credits', true),
       ('f9710000-0000-4000-8000-000000000002', 'Agent Coins', 'x', 'f9700000-0000-4000-8000-000000000001', 3, 0, 'coins', true);

CREATE FUNCTION pg_temp.ask(n int, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', format('{"sub":"f9700000-0000-4000-8000-00000000000%s","role":"authenticated"}', n), true);
  SET LOCAL ROLE authenticated;
  BEGIN
    EXECUTE q INTO v_out;
  EXCEPTION WHEN OTHERS THEN v_out := SQLSTATE;
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  RETURN v_out;
END $$;
CREATE FUNCTION pg_temp.expect(p_label text, p_got text, p_want text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_got IS DISTINCT FROM p_want THEN RAISE EXCEPTION 'ÉCHEC : % (attendu %, obtenu %)', p_label, p_want, p_got; END IF;
  RAISE NOTICE 'OK : %', p_label;
END $$;
CREATE FUNCTION pg_temp.bal(n int, col text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v text;
BEGIN
  EXECUTE format('SELECT trim_scale(coalesce(%I, 0)::numeric)::text FROM public.profiles WHERE user_id = $1', col) INTO v
    USING ('f9700000-0000-4000-8000-00000000000' || n)::uuid;
  RETURN v;
END $$;

-- Droits
SELECT pg_temp.expect('pay_agent : visiteur', CASE WHEN has_function_privilege('anon', 'public.pay_agent(uuid, text, uuid, boolean)', 'EXECUTE') THEN 'oui' ELSE 'non' END, 'non');
SELECT pg_temp.expect('process_agent_payment : compte connecté',
  CASE WHEN bool_or(has_function_privilege('authenticated', p.oid, 'EXECUTE')) THEN 'oui' ELSE 'non' END, 'non')
  FROM pg_proc p WHERE p.proname = 'process_agent_payment';

-- S'engager soi-même sans payer : refusé pour un agent payant, accepté pour un agent sans prix d'engagement.
SELECT pg_temp.expect('engagement payant inscrit à la main',
  pg_temp.ask(2, $q$INSERT INTO public.agent_hires (user_id, agent_id) VALUES ('f9700000-0000-4000-8000-000000000002', 'f9710000-0000-4000-8000-000000000001') RETURNING 'ok'$q$),
  '42501');
SELECT pg_temp.expect('usage sans engagement',
  pg_temp.ask(2, $q$SELECT public.pay_agent('f9710000-0000-4000-8000-000000000001', 'usage')::text$q$), '42501');

-- Engagement : 20 crédits, 15 au créateur (75 %), en crédits.
SELECT pg_temp.expect('engagement payé',
  pg_temp.ask(2, $q$SELECT (public.pay_agent('f9710000-0000-4000-8000-000000000001', 'hire')->>'charged')$q$), '20');
SELECT pg_temp.expect('payeur après engagement', pg_temp.bal(2, 'credits_balance'), '80');
SELECT pg_temp.expect('créateur après engagement (crédits)', pg_temp.bal(1, 'credits_balance'), '15');
SELECT pg_temp.expect('créateur après engagement (Coins inchangés)', pg_temp.bal(1, 'coins_balance'), '0');
SELECT pg_temp.expect('engagement inscrit',
  (SELECT status FROM public.agent_hires WHERE user_id = 'f9700000-0000-4000-8000-000000000002' AND agent_id = 'f9710000-0000-4000-8000-000000000001'), 'active');
SELECT pg_temp.expect('second engagement gratuit',
  pg_temp.ask(2, $q$SELECT (public.pay_agent('f9710000-0000-4000-8000-000000000001', 'hire')->>'charged')$q$), '0');

-- Usage : 10 crédits, 7 au créateur (75 % arrondi en dessous), journal des deux côtés.
SELECT pg_temp.expect('usage payé',
  pg_temp.ask(2, $q$SELECT (public.pay_agent('f9710000-0000-4000-8000-000000000001', 'usage')->>'charged')$q$), '10');
SELECT pg_temp.expect('payeur après usage', pg_temp.bal(2, 'credits_balance'), '70');
SELECT pg_temp.expect('créateur après usage', pg_temp.bal(1, 'credits_balance'), '22');
SELECT pg_temp.expect('journal du payeur',
  (SELECT sum(amount)::text FROM public.credit_transactions WHERE user_id = 'f9700000-0000-4000-8000-000000000002' AND type IN ('AGENT_HIRE', 'AGENT_USE')), '-30');
SELECT pg_temp.expect('journal du créateur',
  (SELECT sum(amount)::text FROM public.credit_transactions WHERE user_id = 'f9700000-0000-4000-8000-000000000001' AND type = 'AGENT_REVENUE'), '22');

-- Son propre agent ne se paie pas ; un solde insuffisant ne débite rien.
SELECT pg_temp.expect('créateur : usage gratuit',
  pg_temp.ask(1, $q$SELECT (public.pay_agent('f9710000-0000-4000-8000-000000000001', 'usage')->>'charged')$q$), '0');
INSERT INTO public.agent_hires (user_id, agent_id) VALUES ('f9700000-0000-4000-8000-000000000003', 'f9710000-0000-4000-8000-000000000002');
SELECT pg_temp.expect('Coins insuffisants',
  pg_temp.ask(3, $q$SELECT public.pay_agent('f9710000-0000-4000-8000-000000000002', 'usage')::text$q$), 'P0001');
SELECT pg_temp.expect('créateur : aucun Coin créé', pg_temp.bal(1, 'coins_balance'), '0');

-- spend_user_coins trouve le profil du compte.
UPDATE public.profiles SET coins_balance = 5 WHERE user_id = 'f9700000-0000-4000-8000-000000000003';
SELECT pg_temp.expect('spend_user_coins débite',
  pg_temp.ask(3, $q$SELECT public.spend_user_coins(2, 'TEST', 'test')::text$q$), NULL);
SELECT pg_temp.expect('Coins après dépense', pg_temp.bal(3, 'coins_balance'), '3');

-- Journaux de facturation : un compte n'y écrit plus.
SELECT pg_temp.expect('revenu inventé',
  pg_temp.ask(2, $q$INSERT INTO public.revenue_share_records (agent_id, beneficiary_type, beneficiary_id, amount) VALUES ('f9710000-0000-4000-8000-000000000001', 'user', 'f9700000-0000-4000-8000-000000000002', 1000) RETURNING 'ok'$q$),
  '42501');

ROLLBACK;
