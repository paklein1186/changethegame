-- Profils : soldes et Stripe illisibles, formule et compteur d'agents protégés (20270119290000_profile_private_columns.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/profile_private_columns.sql
-- Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
INSERT INTO auth.users (id, email, aud, role) VALUES
  ('f9800000-0000-4000-8000-000000000001', 'b1@soldes.test', 'authenticated', 'authenticated'),
  ('f9800000-0000-4000-8000-000000000002', 'b2@soldes.test', 'authenticated', 'authenticated');
INSERT INTO public.profiles (user_id, name) VALUES
  ('f9800000-0000-4000-8000-000000000001', 'b1'), ('f9800000-0000-4000-8000-000000000002', 'b2')
ON CONFLICT DO NOTHING;
UPDATE public.profiles SET credits_balance = 7, coins_balance = 8, ctg_balance = 9,
  stripe_account_id = 'acct_test_soldes', current_plan_code = 'FREE', agent_interactions_this_month = 40
WHERE user_id = 'f9800000-0000-4000-8000-000000000001';

CREATE FUNCTION pg_temp.ask(p_user text, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  IF p_user IS NULL THEN
    SET LOCAL ROLE anon;
  ELSE
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
  END IF;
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

SELECT pg_temp.expect('visiteur : soldes illisibles',
  pg_temp.ask(NULL, $q$SELECT coins_balance::text FROM public.profiles LIMIT 1$q$), '42501');
SELECT pg_temp.expect('compte : soldes des autres illisibles',
  pg_temp.ask('f9800000-0000-4000-8000-000000000002',
    $q$SELECT ctg_balance::text FROM public.profiles WHERE user_id = 'f9800000-0000-4000-8000-000000000001'$q$), '42501');
SELECT pg_temp.expect('compte : le nom reste lisible',
  pg_temp.ask('f9800000-0000-4000-8000-000000000002',
    $q$SELECT name FROM public.profiles WHERE user_id = 'f9800000-0000-4000-8000-000000000001'$q$), 'b1');
SELECT pg_temp.expect('ses propres soldes par my_profile_balances',
  pg_temp.ask('f9800000-0000-4000-8000-000000000001', $q$SELECT (public.my_profile_balances()->>'coins_balance')::numeric::int::text$q$), '8');
SELECT pg_temp.expect('my_profile_balances ne donne que les siens',
  pg_temp.ask('f9800000-0000-4000-8000-000000000002', $q$SELECT (public.my_profile_balances()->>'coins_balance')::numeric::int::text$q$), '0');
SELECT pg_temp.expect('visiteur : my_profile_balances refusée',
  pg_temp.ask(NULL, $q$SELECT public.my_profile_balances()::text$q$), '42501');
SELECT pg_temp.expect('membre : admin_profile_balances refusée',
  pg_temp.ask('f9800000-0000-4000-8000-000000000002', $q$SELECT public.admin_profile_balances(5)::text$q$), '42501');
SELECT pg_temp.expect('classement $CTG public',
  pg_temp.ask(NULL, $q$SELECT jsonb_typeof(public.ctg_leaderboard(5))$q$), 'array');
SELECT pg_temp.expect('visiteur : total $CTG de guilde vide',
  coalesce(pg_temp.ask(NULL, $q$SELECT public.guild_members_ctg_total(gen_random_uuid())::text$q$), 'vide'), '42501');
SELECT pg_temp.expect('totaux de l''économie lisibles par un compte',
  CASE WHEN pg_temp.ask('f9800000-0000-4000-8000-000000000002', $q$SELECT 'ok' FROM public.economy_stats$q$) IN ('ok') THEN 'ok' ELSE 'refusé' END, 'ok');

SELECT pg_temp.expect('visiteur : identifiant Stripe illisible',
  pg_temp.ask(NULL, $q$SELECT stripe_account_id FROM public.profiles LIMIT 1$q$), '42501');
SELECT pg_temp.expect('compte : identifiant Stripe des autres illisible',
  pg_temp.ask('f9800000-0000-4000-8000-000000000002',
    $q$SELECT stripe_account_id FROM public.profiles WHERE user_id = 'f9800000-0000-4000-8000-000000000001'$q$), '42501');
-- Écriture directe sur son propre profil : la formule et le compteur d'agents ne bougent pas, le reste passe.
SELECT pg_temp.ask('f9800000-0000-4000-8000-000000000001',
  $q$UPDATE public.profiles SET current_plan_code = 'PRO', agent_interactions_this_month = 0, headline = 'modifié'
     WHERE user_id = 'f9800000-0000-4000-8000-000000000001' RETURNING 'ok'$q$);
SELECT pg_temp.expect('compte : sa formule ne change pas par écriture directe',
  (SELECT current_plan_code FROM public.profiles WHERE user_id = 'f9800000-0000-4000-8000-000000000001'), 'FREE');
SELECT pg_temp.expect('compte : son compteur d''agents ne se remet pas à zéro',
  (SELECT agent_interactions_this_month::text FROM public.profiles WHERE user_id = 'f9800000-0000-4000-8000-000000000001'), '40');
SELECT pg_temp.expect('compte : les autres champs de son profil changent',
  (SELECT headline FROM public.profiles WHERE user_id = 'f9800000-0000-4000-8000-000000000001'), 'modifié');

SELECT 'Tous les contrôles des profils sont passés' AS resultat;
ROLLBACK;
