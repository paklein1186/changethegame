-- Fonctions monétaires : l'appelant décide (20270114160000_money_functions_caller.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/money_functions_rls.sql
-- À lancer sur une base locale ou de préproduction. Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
-- 1 admin · 2 membre · 3 autre membre
INSERT INTO auth.users (id, email, aud, role)
SELECT ('f9600000-0000-4000-8000-00000000000' || n)::uuid, 'm' || n || '@monnaie.test', 'authenticated', 'authenticated' FROM generate_series(1, 3) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@monnaie.test' ON CONFLICT DO NOTHING;
INSERT INTO public.user_roles (user_id, role) VALUES ('f9600000-0000-4000-8000-000000000001', 'admin');
INSERT INTO public.ctg_wallets (user_id, balance) VALUES ('f9600000-0000-4000-8000-000000000003', 50);
UPDATE public.profiles SET credits_balance = 100 WHERE user_id = 'f9600000-0000-4000-8000-000000000003';

CREATE FUNCTION pg_temp.ask(n int, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', format('{"sub":"f9600000-0000-4000-8000-00000000000%s","role":"authenticated"}', n), true);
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
CREATE FUNCTION pg_temp.can(p_role text, p_name text) RETURNS text LANGUAGE sql AS $$
  SELECT CASE WHEN bool_or(has_function_privilege(p_role, p.oid, 'EXECUTE')) THEN 'oui' ELSE 'non' END
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = p_name
$$;

-- Réservées au serveur
SELECT pg_temp.expect(f || ' : visiteur', pg_temp.can('anon', f), 'non'),
       pg_temp.expect(f || ' : compte connecté', pg_temp.can('authenticated', f), 'non'),
       pg_temp.expect(f || ' : serveur', pg_temp.can('service_role', f), 'oui')
FROM unnest(ARRAY['transfer_ctg', 'exchange_ctg_to_credits', 'apply_ctg_demurrage', 'apply_monthly_demurrage',
  'get_user_id_by_email', 'release_pending_trust_xp', 'check_agent_billing', 'distribute_eco_quest_rewards']) f;

-- Comptes connectés seulement
SELECT pg_temp.expect(f || ' : visiteur', pg_temp.can('anon', f), 'non'),
       pg_temp.expect(f || ' : compte connecté', pg_temp.can('authenticated', f), 'oui')
FROM unnest(ARRAY['admin_grant_ctg', 'admin_deduct_ctg', 'set_ctg_exchange_rate', 'process_trust_renewal']) f;
-- process_agent_payment : serveur seulement depuis 20270119280000 (pay_agent la remplace).
SELECT pg_temp.expect('process_agent_payment : compte connecté', pg_temp.can('authenticated', 'process_agent_payment'), 'non');

-- Un membre qui donne l'identifiant d'un admin ne frappe rien
SELECT pg_temp.expect('dotation : un membre se faisant passer pour l''admin',
  pg_temp.ask(2, $q$SELECT public.admin_grant_ctg('f9600000-0000-4000-8000-000000000001', 'f9600000-0000-4000-8000-000000000002', 1000)::text$q$),
  'P0001');
SELECT pg_temp.expect('retrait : un membre se faisant passer pour l''admin',
  pg_temp.ask(2, $q$SELECT public.admin_deduct_ctg('f9600000-0000-4000-8000-000000000001', 'f9600000-0000-4000-8000-000000000003', 10)::text$q$),
  'P0001');
SELECT pg_temp.expect('taux : un membre se faisant passer pour l''admin',
  pg_temp.ask(2, $q$SELECT public.set_ctg_exchange_rate('f9600000-0000-4000-8000-000000000001', 1, 'test')::text$q$),
  '42501');
SELECT pg_temp.expect('aucun $CTG frappé pour le membre',
  (SELECT coalesce(max(balance), 0)::text FROM public.ctg_wallets WHERE user_id = 'f9600000-0000-4000-8000-000000000002'), '0');

-- L'admin, lui, dote (en son propre nom seulement)
SELECT pg_temp.expect('dotation par l''admin',
  pg_temp.ask(1, $q$SELECT (public.admin_grant_ctg('f9600000-0000-4000-8000-000000000001', 'f9600000-0000-4000-8000-000000000002', 5))->>'granted'$q$),
  '5');
SELECT pg_temp.expect('l''admin ne signe pas au nom d''un autre admin',
  pg_temp.ask(1, $q$SELECT public.admin_grant_ctg('f9600000-0000-4000-8000-000000000002', 'f9600000-0000-4000-8000-000000000002', 5)::text$q$),
  'P0001');

-- Paiement d'agent et renouvellement : pour soi seulement
SELECT pg_temp.expect('paiement d''agent au nom d''un autre',
  pg_temp.ask(2, $q$SELECT public.process_agent_payment('f9600000-0000-4000-8000-000000000003', 1, gen_random_uuid(), 'usage')::text$q$),
  '42501');
SELECT pg_temp.expect('renouvellement de confiance au nom d''un autre',
  pg_temp.ask(2, $q$SELECT public.process_trust_renewal(gen_random_uuid(), 'f9600000-0000-4000-8000-000000000003')::text$q$),
  '42501');
SELECT pg_temp.expect('crédits de l''autre membre intacts',
  (SELECT credits_balance::text FROM public.profiles WHERE user_id = 'f9600000-0000-4000-8000-000000000003'), '100');

-- Fonte : taux plafonné, une seule fois par mois
DO $$ BEGIN
  PERFORM public.apply_monthly_demurrage(1);
  RAISE EXCEPTION 'ÉCHEC : une fonte à 100 %% a été acceptée';
EXCEPTION WHEN raise_exception THEN
  IF SQLERRM LIKE 'ÉCHEC%' THEN RAISE; END IF;
  RAISE NOTICE 'OK : taux de fonte plafonné';
END $$;
UPDATE public.cooperative_settings SET value = to_jsonb(date_trunc('month', now()) - interval '1 day')
WHERE key = 'monthly_demurrage_last_run';
INSERT INTO public.cooperative_settings (key, value)
SELECT 'monthly_demurrage_last_run', to_jsonb(date_trunc('month', now()) - interval '1 day')
WHERE NOT EXISTS (SELECT 1 FROM public.cooperative_settings WHERE key = 'monthly_demurrage_last_run');
SELECT public.apply_monthly_demurrage(0.01);
SELECT pg_temp.expect('première fonte du mois',
  (SELECT credits_balance::text FROM public.profiles WHERE user_id = 'f9600000-0000-4000-8000-000000000003'), '99');
SELECT pg_temp.expect('seconde fonte du mois sans effet',
  (SELECT credits_users_faded::text FROM public.apply_monthly_demurrage(0.01)), '0');
SELECT pg_temp.expect('crédits après la seconde fonte',
  (SELECT credits_balance::text FROM public.profiles WHERE user_id = 'f9600000-0000-4000-8000-000000000003'), '99');

SELECT 'Tous les contrôles des fonctions monétaires sont passés' AS resultat;
ROLLBACK;
