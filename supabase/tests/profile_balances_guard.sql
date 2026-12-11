-- Soldes et comptes Stripe des profils (20270114170000_profile_balances_guard.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/profile_balances_guard.sql
-- À lancer sur une base locale ou de préproduction. Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
INSERT INTO auth.users (id, email, aud, role)
VALUES ('f9700000-0000-4000-8000-000000000001', 's1@soldes.test', 'authenticated', 'authenticated');
INSERT INTO public.profiles (user_id, name) VALUES ('f9700000-0000-4000-8000-000000000001', 's1') ON CONFLICT DO NOTHING;
UPDATE public.profiles SET coins_balance = 10, ctg_balance = 10, credits_balance = 10
WHERE user_id = 'f9700000-0000-4000-8000-000000000001';

CREATE FUNCTION pg_temp.as_member(q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"sub":"f9700000-0000-4000-8000-000000000001","role":"authenticated"}', true);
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
CREATE FUNCTION pg_temp.val(c text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v text;
BEGIN
  EXECUTE format('SELECT %I::text FROM public.profiles WHERE user_id = %L', c, 'f9700000-0000-4000-8000-000000000001') INTO v;
  RETURN v;
END $$;
-- Une fonction vérifiée de la base, appelée par le membre, qui crédite son propre profil.
CREATE FUNCTION public.zz_test_credit_self() RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.profiles SET coins_balance = coins_balance + 5 WHERE user_id = auth.uid();
$$;
GRANT EXECUTE ON FUNCTION public.zz_test_credit_self() TO authenticated;
-- Et une qui tente de se donner des crédits : la règle d'avant (son propre profil) reste.
CREATE FUNCTION public.zz_test_credits_self() RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.profiles SET credits_balance = credits_balance + 5 WHERE user_id = auth.uid();
$$;
GRANT EXECUTE ON FUNCTION public.zz_test_credits_self() TO authenticated;

-- Écriture directe par le membre : soldes inchangés, nom modifié
CREATE TEMP TABLE avant AS SELECT current_plan_code::text AS plan, stripe_account_id::text AS stripe
  FROM public.profiles WHERE user_id = 'f9700000-0000-4000-8000-000000000001';
SELECT pg_temp.as_member($q$UPDATE public.profiles SET coins_balance = 999999, ctg_balance = 999999, credits_balance = 999999,
  current_plan_code = 'pro', stripe_account_id = 'acct_faux', name = 's1 renommé'
  WHERE user_id = 'f9700000-0000-4000-8000-000000000001' RETURNING 'fait'$q$);
SELECT pg_temp.expect('Coins inchangés après écriture directe', pg_temp.val('coins_balance'), '10');
SELECT pg_temp.expect('$CTG inchangés après écriture directe', pg_temp.val('ctg_balance'), '10');
SELECT pg_temp.expect('crédits inchangés après écriture directe', pg_temp.val('credits_balance'), '10');
SELECT pg_temp.expect('plan inchangé après écriture directe', coalesce(pg_temp.val('current_plan_code'), 'aucun'), (SELECT coalesce(plan, 'aucun') FROM avant));
SELECT pg_temp.expect('compte Stripe inchangé après écriture directe', coalesce(pg_temp.val('stripe_account_id'), 'aucun'), (SELECT coalesce(stripe, 'aucun') FROM avant));
SELECT pg_temp.expect('le nom, lui, change', pg_temp.val('name'), 's1 renommé');

-- Une fonction de la base écrit normalement
SELECT pg_temp.as_member($q$SELECT public.zz_test_credit_self()::text$q$);
SELECT pg_temp.expect('une fonction de la base crédite le profil', pg_temp.val('coins_balance'), '15');
SELECT pg_temp.as_member($q$SELECT public.zz_test_credits_self()::text$q$);
SELECT pg_temp.expect('se donner des crédits reste sans effet, même par une fonction', pg_temp.val('credits_balance'), '10');

-- Lecture des comptes Stripe
SELECT pg_temp.expect('visiteur : compte Stripe illisible',
  CASE WHEN has_column_privilege('anon', 'public.profiles', 'stripe_account_id', 'SELECT') THEN 'oui' ELSE 'non' END, 'non');
SELECT pg_temp.expect('compte connecté : compte Stripe illisible',
  CASE WHEN has_column_privilege('authenticated', 'public.profiles', 'stripe_account_id', 'SELECT') THEN 'oui' ELSE 'non' END, 'non');
SELECT pg_temp.expect('compte connecté : Stripe Connect illisible',
  CASE WHEN has_column_privilege('authenticated', 'public.profiles', 'stripe_connect_account_id', 'SELECT') THEN 'oui' ELSE 'non' END, 'non');
SELECT pg_temp.expect('compte connecté : le nom reste lisible',
  CASE WHEN has_column_privilege('authenticated', 'public.profiles', 'name', 'SELECT') THEN 'oui' ELSE 'non' END, 'oui');
SELECT pg_temp.expect('serveur : compte Stripe lisible',
  CASE WHEN has_column_privilege('service_role', 'public.profiles', 'stripe_account_id', 'SELECT') THEN 'oui' ELSE 'non' END, 'oui');

SELECT 'Tous les contrôles des soldes de profil sont passés' AS resultat;
ROLLBACK;
