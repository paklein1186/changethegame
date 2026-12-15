-- Retraits de Coins, soldes et grand livre (20270119140000_coins_withdrawal_guard.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/coins_withdrawal_rls.sql
-- À lancer sur une base locale ou de préproduction. Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
-- 1 admin · 2 membre avec Stripe Connect · 3 membre sans Stripe · 4 compte sans profil
INSERT INTO auth.users (id, email, aud, role)
SELECT ('f9800000-0000-4000-8000-00000000000' || n)::uuid, 'r' || n || '@retraits.test', 'authenticated', 'authenticated'
FROM generate_series(1, 4) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE 'r_@retraits.test' AND u.email <> 'r4@retraits.test'
ON CONFLICT DO NOTHING;
DO $$ BEGIN
  DELETE FROM public.profiles WHERE user_id = 'f9800000-0000-4000-8000-000000000004';
EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'profil 4 gardé (%), le contrôle de création porte alors sur lui', SQLSTATE;
END $$;
INSERT INTO public.user_roles (user_id, role) VALUES ('f9800000-0000-4000-8000-000000000001', 'admin');
UPDATE public.profiles SET coins_balance = 100, ctg_balance = 10, stripe_account_id = 'acct_test', stripe_onboarding_complete = true
WHERE user_id = 'f9800000-0000-4000-8000-000000000002';
UPDATE public.profiles SET coins_balance = 100 WHERE user_id = 'f9800000-0000-4000-8000-000000000003';
INSERT INTO public.ctg_wallets (user_id, balance) VALUES ('f9800000-0000-4000-8000-000000000002', 10)
ON CONFLICT (user_id) DO UPDATE SET balance = 10;
-- Taux de référence du test : 1 Coin = 0,50 €.
UPDATE public.cooperative_settings SET value = '"0.5"'::jsonb WHERE key = 'coins_eur_rate';
INSERT INTO public.cooperative_settings (key, value)
SELECT 'coins_eur_rate', '"0.5"'::jsonb WHERE NOT EXISTS (SELECT 1 FROM public.cooperative_settings WHERE key = 'coins_eur_rate');

CREATE FUNCTION pg_temp.ask(n int, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', format('{"sub":"f9800000-0000-4000-8000-00000000000%s","role":"authenticated"}', n), true);
  SET LOCAL ROLE authenticated;
  BEGIN
    EXECUTE q INTO v_out;
  EXCEPTION WHEN OTHERS THEN v_out := SQLSTATE;
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  RETURN v_out;
END $$;
-- Le serveur ou l'éditeur SQL : aucun compte.
CREATE FUNCTION pg_temp.srv(q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  BEGIN
    EXECUTE q INTO v_out;
  EXCEPTION WHEN OTHERS THEN v_out := SQLSTATE;
  END;
  RETURN v_out;
END $$;
CREATE FUNCTION pg_temp.expect(p_label text, p_got text, p_want text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_got IS DISTINCT FROM p_want THEN RAISE EXCEPTION 'ÉCHEC : % (attendu %, obtenu %)', p_label, p_want, p_got; END IF;
  RAISE NOTICE 'OK : %', p_label;
END $$;
CREATE FUNCTION pg_temp.can(p_role text, p_sig text) RETURNS text LANGUAGE sql AS $$
  SELECT CASE WHEN has_function_privilege(p_role, p_sig, 'EXECUTE') THEN 'oui' ELSE 'non' END
$$;
CREATE FUNCTION pg_temp.coins(n int) RETURNS text LANGUAGE sql AS $$
  SELECT coins_balance::numeric::text FROM public.profiles WHERE user_id = ('f9800000-0000-4000-8000-00000000000' || n)::uuid
$$;
CREATE FUNCTION pg_temp.status(p_id text) RETURNS text LANGUAGE sql AS $$
  SELECT status FROM public.coin_withdrawal_requests WHERE id = p_id::uuid
$$;

-- ─── Soldes et Stripe : rien depuis le navigateur ────────────────────────────────────────────────────────────
SELECT pg_temp.ask(2, $q$UPDATE public.profiles SET coins_balance = 999999, ctg_balance = 999999, biopoints_balance = 999999,
  stripe_account_id = 'acct_faux', stripe_connect_account_id = 'acct_faux', stripe_connect_onboarded = true,
  stripe_onboarding_complete = false, name = 'r2 renommé'
  WHERE user_id = 'f9800000-0000-4000-8000-000000000002' RETURNING 'fait'$q$);
SELECT pg_temp.expect('Coins inchangés après écriture directe', pg_temp.coins(2), '100');
SELECT pg_temp.expect('$CTG du profil inchangés après écriture directe',
  (SELECT ctg_balance::numeric::text FROM public.profiles WHERE user_id = 'f9800000-0000-4000-8000-000000000002'), '10');
SELECT pg_temp.expect('biopoints inchangés après écriture directe',
  (SELECT biopoints_balance::text FROM public.profiles WHERE user_id = 'f9800000-0000-4000-8000-000000000002'), '0');
SELECT pg_temp.expect('statut Connect inchangé après écriture directe',
  (SELECT stripe_account_id || ' ' || coalesce(stripe_connect_account_id, '-') || ' ' || stripe_connect_onboarded || ' ' || stripe_onboarding_complete
   FROM public.profiles WHERE user_id = 'f9800000-0000-4000-8000-000000000002'), 'acct_test - false true');
SELECT pg_temp.expect('le nom, lui, change',
  (SELECT name FROM public.profiles WHERE user_id = 'f9800000-0000-4000-8000-000000000002'), 'r2 renommé');

-- Un profil créé depuis le navigateur commence sans solde ni compte Stripe.
SELECT pg_temp.ask(4, $q$INSERT INTO public.profiles (user_id, name, coins_balance, ctg_balance, stripe_account_id, stripe_onboarding_complete)
  VALUES ('f9800000-0000-4000-8000-000000000004', 'r4', 5000, 5000, 'acct_faux', true) RETURNING 'fait'$q$);
SELECT pg_temp.expect('profil créé par le compte : soldes et Stripe remis à zéro',
  (SELECT coalesce(coins_balance::numeric::text || ' ' || ctg_balance::numeric::text || ' ' || coalesce(stripe_account_id, '-') || ' ' || stripe_onboarding_complete, 'absent')
   FROM public.profiles WHERE user_id = 'f9800000-0000-4000-8000-000000000004'),
  (SELECT CASE WHEN EXISTS (SELECT 1 FROM public.profiles WHERE user_id = 'f9800000-0000-4000-8000-000000000004')
               THEN '0 0 - false' ELSE 'absent' END));

-- $CTG : plus d'écriture de son portefeuille
SELECT pg_temp.expect('ctg_wallets_update_own a disparu',
  (SELECT count(*)::text FROM pg_policies WHERE schemaname = 'public' AND tablename = 'ctg_wallets' AND policyname = 'ctg_wallets_update_own'), '0');
SELECT pg_temp.expect('aucune règle d''écriture sur ctg_wallets',
  (SELECT count(*)::text FROM pg_policies WHERE schemaname = 'public' AND tablename = 'ctg_wallets' AND cmd IN ('INSERT', 'UPDATE', 'DELETE', 'ALL')), '0');
SELECT pg_temp.expect('modifier son solde $CTG',
  pg_temp.ask(2, $q$UPDATE public.ctg_wallets SET balance = 999999 WHERE user_id = 'f9800000-0000-4000-8000-000000000002' RETURNING 'fait'$q$),
  '42501');
SELECT pg_temp.expect('se créer un portefeuille $CTG garni',
  pg_temp.ask(3, $q$INSERT INTO public.ctg_wallets (user_id, balance) VALUES ('f9800000-0000-4000-8000-000000000003', 999999) RETURNING 'fait'$q$),
  '42501');
SELECT pg_temp.expect('solde $CTG intact',
  (SELECT balance::numeric::text FROM public.ctg_wallets WHERE user_id = 'f9800000-0000-4000-8000-000000000002'), '10');

-- ─── Grand livre et demandes : pas d'écriture directe ────────────────────────────────────────────────────────
SELECT pg_temp.expect('insérer une ligne de coin_transactions à son nom',
  pg_temp.ask(2, $q$INSERT INTO public.coin_transactions (user_id, amount, type) VALUES ('f9800000-0000-4000-8000-000000000002', 1000, 'fiat_deposit') RETURNING 'fait'$q$),
  '42501');
SELECT pg_temp.expect('insérer une ligne de coin_transactions au nom d''un autre',
  pg_temp.ask(2, $q$INSERT INTO public.coin_transactions (user_id, amount, type) VALUES ('f9800000-0000-4000-8000-000000000003', 1000, 'fiat_deposit') RETURNING 'fait'$q$),
  '42501');
SELECT pg_temp.expect('insérer directement une demande de retrait',
  pg_temp.ask(2, $q$INSERT INTO public.coin_withdrawal_requests (user_id, amount_tokens, amount_fiat) VALUES ('f9800000-0000-4000-8000-000000000002', 1, 1000000) RETURNING 'fait'$q$),
  '42501');
SELECT pg_temp.expect('aucune règle d''écriture sur coin_transactions ni sur les demandes',
  (SELECT count(*)::text FROM pg_policies WHERE schemaname = 'public' AND tablename IN ('coin_transactions', 'coin_withdrawal_requests')
     AND cmd IN ('INSERT', 'UPDATE', 'DELETE', 'ALL')), '0');

-- ─── Qui exécute quoi ────────────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.expect('demande : visiteur', pg_temp.can('anon', 'public.request_coin_withdrawal(numeric)'), 'non');
SELECT pg_temp.expect('demande : compte connecté', pg_temp.can('authenticated', 'public.request_coin_withdrawal(numeric)'), 'oui');
SELECT pg_temp.expect('décision : visiteur', pg_temp.can('anon', 'public.decide_coin_withdrawal(uuid, boolean, text)'), 'non');
SELECT pg_temp.expect(f || ' : visiteur', pg_temp.can('anon', f), 'non'),
       pg_temp.expect(f || ' : compte connecté', pg_temp.can('authenticated', f), 'non'),
       pg_temp.expect(f || ' : serveur', pg_temp.can('service_role', f), 'oui')
FROM unnest(ARRAY['public.claim_coin_withdrawal(uuid)', 'public.complete_coin_withdrawal(uuid, text)',
                  'public.fail_coin_withdrawal(uuid, text)', 'public.credit_coins_topup(uuid, numeric, numeric, text)']) f;
SELECT pg_temp.expect('rendre une réserve : personne d''autre que la base',
  pg_temp.can('authenticated', 'public.coin_withdrawal_release(uuid)') || pg_temp.can('service_role', 'public.coin_withdrawal_release(uuid)'), 'nonnon');

-- ─── Demander un retrait : la base fixe les euros et réserve le solde ────────────────────────────────────────
SELECT pg_temp.expect('aucune signature n''accepte un montant en euros',
  pg_temp.ask(2, $q$SELECT public.request_coin_withdrawal(40, 1000000)::text$q$), '42883');
CREATE TEMP TABLE w (label text PRIMARY KEY, id text);
INSERT INTO w VALUES ('A', pg_temp.ask(2, $q$SELECT public.request_coin_withdrawal(40)->>'id'$q$));
SELECT pg_temp.expect('euros calculés par la base : 40 Coins × 0,50', (SELECT amount_fiat::text FROM public.coin_withdrawal_requests WHERE id = (SELECT id FROM w WHERE label = 'A')::uuid), '20.00');
SELECT pg_temp.expect('demande en attente', pg_temp.status((SELECT id FROM w WHERE label = 'A')), 'pending');
SELECT pg_temp.expect('Coins réservés dès la demande', pg_temp.coins(2), '60');
SELECT pg_temp.expect('réserve inscrite au grand livre',
  (SELECT amount::numeric::text FROM public.coin_transactions WHERE idempotency_key = 'withdrawal:' || (SELECT id FROM w WHERE label = 'A')), '-40');
SELECT pg_temp.expect('solde insuffisant refusé',
  pg_temp.ask(2, $q$SELECT public.request_coin_withdrawal(61)::text$q$), 'P0001');
SELECT pg_temp.expect('rien réservé après un refus', pg_temp.coins(2), '60');
INSERT INTO w VALUES ('B', pg_temp.ask(2, $q$SELECT public.request_coin_withdrawal(60)->>'id'$q$));
SELECT pg_temp.expect('seconde demande sur le reste', pg_temp.coins(2), '0');
SELECT pg_temp.expect('les Coins déjà réservés ne servent pas deux fois',
  pg_temp.ask(2, $q$SELECT public.request_coin_withdrawal(2)::text$q$), 'P0001');
SELECT pg_temp.expect('montant négatif refusé',
  pg_temp.ask(2, $q$SELECT public.request_coin_withdrawal(-10)::text$q$), '22023');
SELECT pg_temp.expect('moins d''un euro refusé',
  pg_temp.ask(3, $q$SELECT public.request_coin_withdrawal(1)::text$q$), 'P0001');
SELECT pg_temp.expect('sans Stripe Connect, pas de demande',
  pg_temp.ask(3, $q$SELECT public.request_coin_withdrawal(10)::text$q$), 'P0001');
SELECT pg_temp.expect('rien réservé sans Stripe Connect', pg_temp.coins(3), '100');

-- ─── Décision : un admin de la plateforme ────────────────────────────────────────────────────────────────────
SELECT pg_temp.expect('le membre n''approuve pas sa propre demande',
  pg_temp.ask(2, format($q$SELECT public.decide_coin_withdrawal(%L, true)::text$q$, (SELECT id FROM w WHERE label = 'A'))), '42501');
SELECT pg_temp.expect('le membre ne change pas le statut directement',
  pg_temp.ask(2, format($q$UPDATE public.coin_withdrawal_requests SET status = 'approved' WHERE id = %L RETURNING 'fait'$q$, (SELECT id FROM w WHERE label = 'A'))), '42501');
SELECT pg_temp.expect('l''admin ne change pas non plus le montant directement',
  pg_temp.ask(1, format($q$UPDATE public.coin_withdrawal_requests SET amount_fiat = 1000000 WHERE id = %L RETURNING 'fait'$q$, (SELECT id FROM w WHERE label = 'A'))), '42501');
SELECT pg_temp.expect('l''admin approuve',
  pg_temp.ask(1, format($q$SELECT public.decide_coin_withdrawal(%L, true)->>'status'$q$, (SELECT id FROM w WHERE label = 'A'))), 'approved');
SELECT pg_temp.expect('l''admin refuse l''autre',
  pg_temp.ask(1, format($q$SELECT public.decide_coin_withdrawal(%L, false, 'test')->>'status'$q$, (SELECT id FROM w WHERE label = 'B'))), 'rejected');
SELECT pg_temp.expect('refus : les Coins reviennent', pg_temp.coins(2), '60');
SELECT pg_temp.expect('refus : une seule ligne de remboursement',
  (SELECT count(*)::text FROM public.coin_transactions WHERE idempotency_key = 'withdrawal_refund:' || (SELECT id FROM w WHERE label = 'B')), '1');
SELECT pg_temp.expect('pas de seconde décision',
  pg_temp.ask(1, format($q$SELECT public.decide_coin_withdrawal(%L, false)::text$q$, (SELECT id FROM w WHERE label = 'B'))), 'P0001');
SELECT pg_temp.expect('pas de second remboursement', pg_temp.coins(2), '60');

-- ─── Versement : une seule prise en charge, échec sûr remboursé ──────────────────────────────────────────────
SELECT pg_temp.expect('une demande non approuvée ne se verse pas',
  pg_temp.srv(format($q$SELECT public.claim_coin_withdrawal(%L)::text$q$, (SELECT id FROM w WHERE label = 'B'))), 'P0001');
SELECT pg_temp.expect('prise en charge : montant relu en base',
  pg_temp.srv(format($q$SELECT public.claim_coin_withdrawal(%L)->>'amount_fiat'$q$, (SELECT id FROM w WHERE label = 'A'))), '20.00');
SELECT pg_temp.expect('en cours de versement', pg_temp.status((SELECT id FROM w WHERE label = 'A')), 'processing');
SELECT pg_temp.expect('un second appel échoue',
  pg_temp.srv(format($q$SELECT public.claim_coin_withdrawal(%L)::text$q$, (SELECT id FROM w WHERE label = 'A'))), 'P0001');
SELECT pg_temp.expect('échec Stripe : demande en échec',
  pg_temp.srv(format($q$SELECT public.fail_coin_withdrawal(%L, 'test')->>'status'$q$, (SELECT id FROM w WHERE label = 'A'))), 'failed');
SELECT pg_temp.expect('échec Stripe : les Coins reviennent', pg_temp.coins(2), '100');
SELECT pg_temp.expect('pas de second échec',
  pg_temp.srv(format($q$SELECT public.fail_coin_withdrawal(%L)::text$q$, (SELECT id FROM w WHERE label = 'A'))), 'P0001');

INSERT INTO w VALUES ('C', pg_temp.ask(2, $q$SELECT public.request_coin_withdrawal(10)->>'id'$q$));
SELECT pg_temp.ask(1, format($q$SELECT public.decide_coin_withdrawal(%L, true)->>'status'$q$, (SELECT id FROM w WHERE label = 'C')));
SELECT pg_temp.srv(format($q$SELECT public.claim_coin_withdrawal(%L)::text$q$, (SELECT id FROM w WHERE label = 'C')));
SELECT pg_temp.expect('versement terminé',
  pg_temp.srv(format($q$SELECT public.complete_coin_withdrawal(%L, 'tr_test')->>'status'$q$, (SELECT id FROM w WHERE label = 'C'))), 'completed');
SELECT pg_temp.expect('versement : le transfert est noté',
  (SELECT stripe_transfer_id FROM public.coin_withdrawal_requests WHERE id = (SELECT id FROM w WHERE label = 'C')::uuid), 'tr_test');
SELECT pg_temp.expect('versement : les Coins restent débités', pg_temp.coins(2), '90');
SELECT pg_temp.expect('un versement terminé n''échoue plus',
  pg_temp.srv(format($q$SELECT public.fail_coin_withdrawal(%L)::text$q$, (SELECT id FROM w WHERE label = 'C'))), 'P0001');

-- Demande antérieure à la migration (rien réservé) : refusable, jamais approuvée ni remboursée.
INSERT INTO public.coin_withdrawal_requests (id, user_id, amount_tokens, amount_fiat, status)
VALUES ('f9800000-0000-4000-8000-0000000000aa', 'f9800000-0000-4000-8000-000000000003', 50, 50, 'pending');
SELECT pg_temp.expect('ancienne demande : pas d''approbation',
  pg_temp.ask(1, $q$SELECT public.decide_coin_withdrawal('f9800000-0000-4000-8000-0000000000aa', true)::text$q$), 'P0001');
SELECT pg_temp.expect('ancienne demande : refus possible',
  pg_temp.ask(1, $q$SELECT public.decide_coin_withdrawal('f9800000-0000-4000-8000-0000000000aa', false)->>'status'$q$), 'rejected');
SELECT pg_temp.expect('ancienne demande : aucun remboursement de ce qui n''a pas été débité', pg_temp.coins(3), '100');

-- ─── Achat de Coins : une session Stripe ne crédite qu'une fois ──────────────────────────────────────────────
SELECT pg_temp.expect('achat crédité',
  pg_temp.srv($q$SELECT public.credit_coins_topup('f9800000-0000-4000-8000-000000000002', 25, 12.5, 'cs_test_1')->>'credited'$q$), 'true');
SELECT pg_temp.expect('relivraison Stripe sans effet',
  pg_temp.srv($q$SELECT public.credit_coins_topup('f9800000-0000-4000-8000-000000000002', 25, 12.5, 'cs_test_1')->>'credited'$q$), 'false');
SELECT pg_temp.expect('Coins crédités une seule fois', pg_temp.coins(2), '115');

-- ─── spend_user_coins : un montant négatif ne crédite pas ────────────────────────────────────────────────────
SELECT pg_temp.expect('dépense négative refusée',
  pg_temp.ask(2, $q$SELECT public.spend_user_coins(-1000, 'AGENT_USE')::text$q$), '22023');
SELECT pg_temp.expect('Coins intacts après la dépense négative', pg_temp.coins(2), '115');

-- ─── Le grand livre justifie le solde du membre ──────────────────────────────────────────────────────────────
SELECT pg_temp.expect('somme des mouvements depuis la première demande',
  (SELECT sum(amount)::numeric::text FROM public.coin_transactions WHERE user_id = 'f9800000-0000-4000-8000-000000000002'), '15');

SELECT 'Tous les contrôles des retraits de Coins sont passés' AS resultat;
ROLLBACK;
