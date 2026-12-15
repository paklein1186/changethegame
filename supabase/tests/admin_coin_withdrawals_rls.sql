-- Écran d'administration des retraits de Coins (20270119170000_admin_coin_withdrawals.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/admin_coin_withdrawals_rls.sql
-- À lancer sur une base locale ou de préproduction, après 20270119140000 et 20270119160000. Transaction annulée à la
-- fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
-- 1 admin · 2 superadmin · 3 membre avec Stripe Connect · 4 membre sans Stripe
INSERT INTO auth.users (id, email, aud, role)
SELECT ('f9810000-0000-4000-8000-00000000000' || n)::uuid, 'a' || n || '@retraits-admin.test', 'authenticated', 'authenticated'
FROM generate_series(1, 4) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, 'Personne ' || split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE 'a_@retraits-admin.test'
ON CONFLICT DO NOTHING;
INSERT INTO public.user_roles (user_id, role) VALUES
  ('f9810000-0000-4000-8000-000000000001', 'admin'), ('f9810000-0000-4000-8000-000000000002', 'superadmin');
UPDATE public.profiles SET coins_balance = 100, stripe_account_id = 'acct_retraitadmin', stripe_onboarding_complete = true
WHERE user_id = 'f9810000-0000-4000-8000-000000000003';
-- Taux de référence du test : 1 Coin = 0,50 €.
UPDATE public.cooperative_settings SET value = '"0.5"'::jsonb WHERE key = 'coins_eur_rate';
INSERT INTO public.cooperative_settings (key, value)
SELECT 'coins_eur_rate', '"0.5"'::jsonb WHERE NOT EXISTS (SELECT 1 FROM public.cooperative_settings WHERE key = 'coins_eur_rate');

CREATE FUNCTION pg_temp.ask(n int, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', format('{"sub":"f9810000-0000-4000-8000-00000000000%s","role":"authenticated"}', n), true);
  SET LOCAL ROLE authenticated;
  BEGIN
    EXECUTE q INTO v_out;
  EXCEPTION WHEN OTHERS THEN v_out := SQLSTATE;
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  RETURN v_out;
END $$;
-- Le serveur (process-gameb-withdrawal avec la clé de service) : aucun compte.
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
  SELECT trim_scale(coins_balance::numeric)::text FROM public.profiles WHERE user_id = ('f9810000-0000-4000-8000-00000000000' || n)::uuid
$$;
-- Les notifications de retrait reçues par la personne 3 : clé:statut, dans l'ordre.
CREATE FUNCTION pg_temp.notes() RETURNS text LANGUAGE sql AS $$
  SELECT coalesce(string_agg(data->'i18n'->>'key', ',' ORDER BY created_at, data->>'sourceId'), '')
  FROM public.notifications WHERE user_id = 'f9810000-0000-4000-8000-000000000003' AND type = 'COIN_WITHDRAWAL'
$$;
CREATE TEMP TABLE w (label text PRIMARY KEY, id text);
GRANT ALL ON w TO authenticated;

-- ─── Droits ──────────────────────────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.expect('liste : visiteur', pg_temp.can('anon', 'public.admin_coin_withdrawals(integer)'), 'non');
SELECT pg_temp.expect('notification interne : compte connecté', pg_temp.can('authenticated', 'public.coin_withdrawal_notify(uuid, uuid)'), 'non');
SELECT pg_temp.expect('notification interne : serveur', pg_temp.can('service_role', 'public.coin_withdrawal_notify(uuid, uuid)'), 'non');
SELECT pg_temp.expect('versement : compte connecté', pg_temp.can('authenticated', 'public.complete_coin_withdrawal(uuid, text)'), 'non');
SELECT pg_temp.expect('échec : compte connecté', pg_temp.can('authenticated', 'public.fail_coin_withdrawal(uuid, text)'), 'non');
SELECT pg_temp.expect('versement : serveur', pg_temp.can('service_role', 'public.complete_coin_withdrawal(uuid, text)'), 'oui');
SELECT pg_temp.expect('décision : compte connecté (contrôle dans la fonction)', pg_temp.can('authenticated', 'public.decide_coin_withdrawal(uuid, boolean, text)'), 'oui');

-- ─── Une demande, vue par l'administration ───────────────────────────────────────────────────────────────────────
INSERT INTO w VALUES ('A', pg_temp.ask(3, $q$SELECT public.request_coin_withdrawal(40)->>'id'$q$));
SELECT pg_temp.expect('la demande est créée', (SELECT length(id)::text FROM w WHERE label = 'A'), '36');
SELECT pg_temp.expect('un membre ne lit pas la liste', pg_temp.ask(3, $q$SELECT count(*)::text FROM public.admin_coin_withdrawals()$q$), '42501');
SELECT pg_temp.expect('un membre ne lit pas « À traiter »', pg_temp.ask(4, $q$SELECT count(*)::text FROM public.platform_pending_actions()$q$), '42501');
SELECT pg_temp.expect('un admin lit la demande',
  pg_temp.ask(1, format($q$SELECT status || ' ' || amount_tokens::numeric::text || ' ' || amount_fiat::numeric::text || ' ' || current_rate::text
    || ' ' || connect_ready || ' ' || reserved FROM public.admin_coin_withdrawals() WHERE id = %L$q$, (SELECT id FROM w WHERE label = 'A'))),
  'pending 40 20.00 0.5 true true');
SELECT pg_temp.expect('un superadmin lit la demande (la règle de la table ne laisse passer que « admin »)',
  pg_temp.ask(2, format($q$SELECT user_name FROM public.admin_coin_withdrawals() WHERE id = %L$q$, (SELECT id FROM w WHERE label = 'A'))),
  'Personne a3');
SELECT pg_temp.expect('aucun identifiant Stripe dans la liste',
  pg_temp.ask(1, $q$SELECT count(*)::text FROM public.admin_coin_withdrawals() l WHERE row_to_json(l)::text LIKE '%acct_%'$q$), '0');
SELECT pg_temp.expect('« À traiter » : la demande, son statut, sans montant',
  pg_temp.ask(1, format($q$SELECT title || ' | ' || detail || ' | ' || link FROM public.platform_pending_actions()
    WHERE kind = 'coin_withdrawal' AND item_id = %L$q$, (SELECT id FROM w WHERE label = 'A'))),
  'Personne a3 | pending | /admin/economy/payments?tab=withdrawals');
SELECT pg_temp.expect('« À traiter » : aucun montant ni compte Stripe',
  pg_temp.ask(2, $q$SELECT count(*)::text FROM public.platform_pending_actions() p
    WHERE p.kind = 'coin_withdrawal' AND (row_to_json(p)::text LIKE '%acct_%' OR row_to_json(p)::text LIKE '%20.00%')$q$), '0');

-- ─── Approuvée puis versée : deux notifications ──────────────────────────────────────────────────────────────────
SELECT pg_temp.expect('un superadmin approuve',
  pg_temp.ask(2, format($q$SELECT public.decide_coin_withdrawal(%L, true)->>'status'$q$, (SELECT id FROM w WHERE label = 'A'))), 'approved');
SELECT pg_temp.expect('la personne apprend que son retrait est validé', pg_temp.notes(), 'coinWithdrawalApproved');
SELECT pg_temp.expect('texte de repli en français',
  (SELECT body FROM public.notifications WHERE user_id = 'f9810000-0000-4000-8000-000000000003' AND type = 'COIN_WITHDRAWAL'),
  'Votre retrait de 40 Coins est validé : le virement va suivre');
SELECT pg_temp.expect('la notification mène au portefeuille, au nom de l''admin',
  (SELECT deep_link_url || ' ' || sender_user_id FROM public.notifications WHERE user_id = 'f9810000-0000-4000-8000-000000000003' AND type = 'COIN_WITHDRAWAL'),
  '/work?tab=wallet f9810000-0000-4000-8000-000000000002');
SELECT pg_temp.expect('« À traiter » : une demande approuvée attend son versement',
  pg_temp.ask(1, format($q$SELECT detail FROM public.platform_pending_actions() WHERE kind = 'coin_withdrawal' AND item_id = %L$q$,
    (SELECT id FROM w WHERE label = 'A'))), 'approved');
SELECT pg_temp.srv(format($q$SELECT public.claim_coin_withdrawal(%L)::text$q$, (SELECT id FROM w WHERE label = 'A')));
SELECT pg_temp.expect('versée par le serveur',
  pg_temp.srv(format($q$SELECT public.complete_coin_withdrawal(%L, 'tr_retraitadmin')->>'status'$q$, (SELECT id FROM w WHERE label = 'A'))), 'completed');
SELECT pg_temp.expect('la personne apprend que le virement est parti', pg_temp.notes(), 'coinWithdrawalApproved,coinWithdrawalCompleted');
SELECT pg_temp.expect('une demande versée sort de « À traiter »',
  pg_temp.ask(1, format($q$SELECT count(*)::text FROM public.platform_pending_actions() WHERE item_id = %L$q$, (SELECT id FROM w WHERE label = 'A'))), '0');
SELECT pg_temp.expect('l''historique la garde, sans l''identifiant du virement',
  pg_temp.ask(1, format($q$SELECT status || ' ' || coalesce(reviewer_name, '-') || ' ' || (row_to_json(l)::text LIKE '%%tr_retraitadmin%%')
    FROM public.admin_coin_withdrawals() l WHERE id = %L$q$, (SELECT id FROM w WHERE label = 'A'))),
  'completed Personne a2 false');

-- ─── Refusée avec un motif : les Coins reviennent, le motif est transmis ────────────────────────────────────────
DELETE FROM public.notifications WHERE user_id = 'f9810000-0000-4000-8000-000000000003';
INSERT INTO w VALUES ('B', pg_temp.ask(3, $q$SELECT public.request_coin_withdrawal(20)->>'id'$q$));
SELECT pg_temp.expect('Coins réservés', pg_temp.coins(3), '40');
SELECT pg_temp.expect('un admin refuse avec un motif',
  pg_temp.ask(1, format($q$SELECT public.decide_coin_withdrawal(%L, false, 'Compte à vérifier')->>'status'$q$, (SELECT id FROM w WHERE label = 'B'))), 'rejected');
SELECT pg_temp.expect('Coins rendus', pg_temp.coins(3), '60');
SELECT pg_temp.expect('la personne apprend le refus et son motif',
  (SELECT data->'i18n'->>'key' || ' | ' || body FROM public.notifications WHERE user_id = 'f9810000-0000-4000-8000-000000000003' AND type = 'COIN_WITHDRAWAL'),
  'coinWithdrawalRejected | Votre retrait de 20 Coins n''a pas été retenu : les Coins restent sur votre solde. Compte à vérifier');

-- ─── Échec du virement : Coins rendus, personne prévenue, identifiants Stripe masqués ───────────────────────────
DELETE FROM public.notifications WHERE user_id = 'f9810000-0000-4000-8000-000000000003';
INSERT INTO w VALUES ('C', pg_temp.ask(3, $q$SELECT public.request_coin_withdrawal(10)->>'id'$q$));
SELECT pg_temp.ask(1, format($q$SELECT public.decide_coin_withdrawal(%L, true)->>'status'$q$, (SELECT id FROM w WHERE label = 'C')));
SELECT pg_temp.srv(format($q$SELECT public.claim_coin_withdrawal(%L)::text$q$, (SELECT id FROM w WHERE label = 'C')));
SELECT pg_temp.expect('« À traiter » : un virement incertain reste à vérifier',
  pg_temp.ask(1, format($q$SELECT detail FROM public.platform_pending_actions() WHERE kind = 'coin_withdrawal' AND item_id = %L$q$,
    (SELECT id FROM w WHERE label = 'C'))), 'processing');
SELECT pg_temp.expect('échec signalé par le serveur',
  pg_temp.srv(format($q$SELECT public.fail_coin_withdrawal(%L, 'coin_withdrawal.stripe_refused: No such destination: ''acct_retraitadmin''')->>'status'$q$,
    (SELECT id FROM w WHERE label = 'C'))), 'failed');
SELECT pg_temp.expect('Coins rendus après l''échec', pg_temp.coins(3), '60');
SELECT pg_temp.expect('la personne apprend que le virement n''est pas parti', pg_temp.notes(), 'coinWithdrawalApproved,coinWithdrawalFailed');
SELECT pg_temp.expect('la note d''échec est lisible, sans le compte Stripe',
  pg_temp.ask(1, format($q$SELECT admin_note FROM public.admin_coin_withdrawals() WHERE id = %L$q$, (SELECT id FROM w WHERE label = 'C'))),
  'coin_withdrawal.stripe_refused: No such destination: ''…''');

-- ─── Une ancienne demande (rien réservé) : listée, refusable seulement ──────────────────────────────────────────
INSERT INTO public.coin_withdrawal_requests (id, user_id, amount_tokens, amount_fiat, currency, status)
VALUES ('f9810000-0000-4000-8000-0000000000aa', 'f9810000-0000-4000-8000-000000000004', 30, 30, 'EUR', 'pending');
SELECT pg_temp.expect('ancienne demande : listée, non réservée, compte Connect absent',
  pg_temp.ask(1, $q$SELECT reserved || ' ' || connect_ready FROM public.admin_coin_withdrawals() WHERE id = 'f9810000-0000-4000-8000-0000000000aa'$q$),
  'false false');
SELECT pg_temp.expect('les demandes ouvertes d''abord',
  pg_temp.ask(1, $q$SELECT id::text FROM public.admin_coin_withdrawals() LIMIT 1$q$), 'f9810000-0000-4000-8000-0000000000aa');
SELECT pg_temp.expect('ancienne demande : pas d''approbation',
  pg_temp.ask(1, $q$SELECT public.decide_coin_withdrawal('f9810000-0000-4000-8000-0000000000aa', true)::text$q$), 'P0001');
SELECT pg_temp.expect('ancienne demande : refus',
  pg_temp.ask(1, $q$SELECT public.decide_coin_withdrawal('f9810000-0000-4000-8000-0000000000aa', false)->>'status'$q$), 'rejected');

-- ─── « À traiter » garde toutes ses sortes, et les textes ────────────────────────────────────────────────────────
SELECT pg_temp.expect('les quatre textes de retrait existent',
  (SELECT count(*)::text FROM unnest(ARRAY['coinWithdrawalApproved', 'coinWithdrawalRejected', 'coinWithdrawalCompleted', 'coinWithdrawalFailed']) k
   WHERE (public.notification_fr_text(k, '{}'::jsonb)).title IS NOT NULL), '4');
SELECT pg_temp.expect('les textes d''avant restent',
  (public.notification_fr_text('territoryStewardAccepted', '{"territory":"Namur"}'::jsonb)).title, 'Vous êtes steward de Namur');

ROLLBACK;
