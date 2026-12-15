-- Suites des retraits de Coins et du séquestre en crédits (20270119230000_argent_suites_retraits_sequestre.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/argent_suites_rls.sql
-- À lancer sur une base locale ou de préproduction à jour des migrations. Transaction annulée à la fin : rien n'est
-- écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
-- 1 créatrice des quêtes · 2 financeuse (et demandeuse de retrait) · 3 lead · 4 contributrice · 5 admin ·
-- 6 superadmin · 7 personne extérieure · 8 admin qui ne veut pas d'alerte de paiement
INSERT INTO auth.users (id, email, aud, role)
SELECT ('f9e30000-0000-4000-8000-00000000000' || n)::uuid, 'x' || n || '@argent-suites.test', 'authenticated', 'authenticated'
FROM generate_series(1, 8) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, 'Personne ' || split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@argent-suites.test'
ON CONFLICT DO NOTHING;
UPDATE public.profiles SET credits_balance = 100, coins_balance = 100
WHERE user_id::text LIKE 'f9e30000-0000-4000-8000-00000000000_';
INSERT INTO public.user_roles (user_id, role) VALUES
  ('f9e30000-0000-4000-8000-000000000005', 'admin'), ('f9e30000-0000-4000-8000-000000000006', 'superadmin'),
  ('f9e30000-0000-4000-8000-000000000008', 'admin');
INSERT INTO public.notification_preferences (user_id, notify_payments_and_shares)
VALUES ('f9e30000-0000-4000-8000-000000000008', false)
ON CONFLICT (user_id) DO UPDATE SET notify_payments_and_shares = false;
-- Taux de référence du test : 1 Coin = 0,50 €.
UPDATE public.cooperative_settings SET value = '"0.5"'::jsonb WHERE key = 'coins_eur_rate';
INSERT INTO public.cooperative_settings (key, value)
SELECT 'coins_eur_rate', '"0.5"'::jsonb WHERE NOT EXISTS (SELECT 1 FROM public.cooperative_settings WHERE key = 'coins_eur_rate');

CREATE FUNCTION pg_temp.ask(n int, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', format('{"sub":"f9e30000-0000-4000-8000-00000000000%s","role":"authenticated"}', n), true);
  SET LOCAL ROLE authenticated;
  BEGIN
    EXECUTE q INTO v_out;
  EXCEPTION WHEN OTHERS THEN v_out := SQLSTATE || ' ' || SQLERRM;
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
CREATE FUNCTION pg_temp.can(p_role text, p_sig text) RETURNS text LANGUAGE sql AS $$
  SELECT CASE WHEN has_function_privilege(p_role, p_sig, 'EXECUTE') THEN 'oui' ELSE 'non' END
$$;
CREATE FUNCTION pg_temp.u(n int) RETURNS uuid LANGUAGE sql AS $$ SELECT ('f9e30000-0000-4000-8000-00000000000' || n)::uuid $$;
CREATE FUNCTION pg_temp.q(n int) RETURNS uuid LANGUAGE sql AS $$ SELECT ('f9e30000-0000-4000-8000-0000000000a' || n)::uuid $$;
CREATE FUNCTION pg_temp.w(n int) RETURNS uuid LANGUAGE sql AS $$ SELECT ('f9e30000-0000-4000-8000-0000000000b' || n)::uuid $$;
CREATE FUNCTION pg_temp.credits(n int) RETURNS text LANGUAGE sql AS $$
  SELECT credits_balance::text FROM public.profiles WHERE user_id = pg_temp.u(n)
$$;

-- ---------------------------------------------------------------------------
-- 1. Droits d'exécution
-- ---------------------------------------------------------------------------
SELECT pg_temp.expect(f || ' : visiteur', pg_temp.can('anon', f), 'non'),
       pg_temp.expect(f || ' : compte connecté', pg_temp.can('authenticated', f), 'oui')
FROM unnest(ARRAY['public.mark_coin_withdrawal_paid(uuid, text, text)', 'public.mark_coin_withdrawal_failed(uuid, text)',
  'public.refund_quest_funding(uuid)', 'public.quest_escrow_remainder(uuid)',
  'public.decide_quest_escrow_remainder(uuid, text, jsonb, uuid)', 'public.admin_quest_credit_escrows()']) f;
SELECT pg_temp.expect(f || ' : fermée aux comptes', pg_temp.can('authenticated', f), 'non')
FROM unnest(ARRAY['public.complete_coin_withdrawal(uuid, text)', 'public.fail_coin_withdrawal(uuid, text)',
  'public.coin_withdrawal_manual_check(uuid, text)', 'public.notification_write_system(uuid, text, text, jsonb, text, text, text, jsonb)',
  'public.quest_credit_claims(uuid)', 'public.quest_credit_refund_plan(uuid, bigint)', 'public.quest_credit_refund(uuid, uuid)',
  'public.settle_quest_escrow_remainders()', 'public.quest_escrow_lead_ids(uuid)']) f;
SELECT pg_temp.expect('l''échéance est planifiée', (SELECT count(*)::text FROM cron.job WHERE jobname = 'quest-escrow-remainders-hourly'), '1');

-- ---------------------------------------------------------------------------
-- 2. Retraits : jamais sa propre demande ; clôture à la main par un·e superadmin
-- ---------------------------------------------------------------------------
INSERT INTO public.coin_withdrawal_requests (id, user_id, amount_tokens, amount_fiat, currency, status, reserved_at, reviewed_by_user_id)
VALUES (pg_temp.w(1), pg_temp.u(6), 10, 5, 'EUR', 'pending', now(), NULL),
       (pg_temp.w(2), pg_temp.u(2), 10, 5, 'EUR', 'pending', now(), NULL),
       (pg_temp.w(3), pg_temp.u(2), 10, 5, 'EUR', 'processing', now(), pg_temp.u(5)),
       (pg_temp.w(4), pg_temp.u(6), 10, 5, 'EUR', 'processing', now(), pg_temp.u(5)),
       (pg_temp.w(5), pg_temp.u(3), 10, 5, 'EUR', 'processing', now(), pg_temp.u(5));

SELECT pg_temp.expect('un·e superadmin ne décide pas sa propre demande', left(pg_temp.ask(6,
  format('SELECT public.decide_coin_withdrawal(%L, true)::text', pg_temp.w(1))), 5), '42501');
SELECT pg_temp.expect('un·e autre admin la décide', (pg_temp.ask(5,
  format('SELECT public.decide_coin_withdrawal(%L, false, ''non'')::text', pg_temp.w(1))))::jsonb->>'status', 'rejected');
SELECT pg_temp.expect('un admin simple ne clôt pas à la main', left(pg_temp.ask(5,
  format('SELECT public.mark_coin_withdrawal_paid(%L, ''Virement trouvé dans Stripe'')::text', pg_temp.w(3))), 5), '42501');
SELECT pg_temp.expect('note trop courte', left(pg_temp.ask(6,
  format('SELECT public.mark_coin_withdrawal_paid(%L, ''ok'')::text', pg_temp.w(3))), 5), '22023');
SELECT pg_temp.expect('identifiant de virement mal formé', left(pg_temp.ask(6,
  format('SELECT public.mark_coin_withdrawal_paid(%L, ''Virement trouvé dans Stripe'', ''tr 1;--'')::text', pg_temp.w(3))), 5), '22023');
SELECT pg_temp.expect('pas sa propre demande', left(pg_temp.ask(6,
  format('SELECT public.mark_coin_withdrawal_failed(%L, ''Aucun virement dans Stripe'')::text', pg_temp.w(4))), 5), '42501');
SELECT pg_temp.expect('seulement une demande au virement incertain', left(pg_temp.ask(6,
  format('SELECT public.mark_coin_withdrawal_failed(%L, ''Aucun virement dans Stripe'')::text', pg_temp.w(2))), 5), 'P0001');
SELECT pg_temp.expect('marquée versée', (pg_temp.ask(6,
  format('SELECT public.mark_coin_withdrawal_paid(%L, ''Virement trouvé dans Stripe le 15/12'', ''tr_ABC123'')::text', pg_temp.w(3))))::jsonb->>'status', 'completed');
SELECT pg_temp.expect('versée : identifiant gardé, note et auteur', (SELECT stripe_transfer_id || '|' || admin_note || '|' || (manual_resolved_by = pg_temp.u(6))::text
  FROM public.coin_withdrawal_requests WHERE id = pg_temp.w(3)), 'tr_ABC123|Virement trouvé dans Stripe le 15/12|true');
SELECT pg_temp.expect('la personne est prévenue', (SELECT count(*)::text FROM public.notifications
  WHERE user_id = pg_temp.u(2) AND data->'i18n'->>'key' = 'coinWithdrawalCompleted'), '1');
SELECT pg_temp.expect('marquée échouée', (pg_temp.ask(6,
  format('SELECT public.mark_coin_withdrawal_failed(%L, ''Aucun virement dans Stripe'')::text', pg_temp.w(5))))::jsonb->>'status', 'failed');
SELECT pg_temp.expect('échouée : Coins rendus', (SELECT trim_scale(coins_balance::numeric)::text FROM public.profiles WHERE user_id = pg_temp.u(3)), '110');
SELECT pg_temp.expect('la liste dit quelle demande est la sienne et laquelle se clôt à la main', pg_temp.ask(6,
  $q$SELECT string_agg(right(id::text, 2) || ':' || own_request || ':' || can_mark || ':' || manually_resolved, ',' ORDER BY id)
     FROM public.admin_coin_withdrawals() WHERE user_id::text LIKE 'f9e30000-%'$q$),
  'b1:true:false:false,b2:false:false:false,b3:false:false:true,b4:true:false:false,b5:false:false:true');

-- Alerte aux admins : une vraie demande (request_coin_withdrawal) de la personne 2.
UPDATE public.profiles SET stripe_account_id = 'acct_argentsuites', stripe_onboarding_complete = true WHERE user_id = pg_temp.u(2);
SELECT pg_temp.expect('nouvelle demande', (pg_temp.ask(2, $q$SELECT public.request_coin_withdrawal(4)::text$q$))::jsonb->>'status', 'pending');
SELECT pg_temp.expect('admins prévenus selon leur préférence, sans montant', (SELECT string_agg(right(n.user_id::text, 1), ',' ORDER BY n.user_id)
  || '|' || bool_and(n.body = 'Personne x2 demande un retrait de Coins : à approuver ou refuser'
       AND n.deep_link_url = '/admin/economy/payments?tab=withdrawals')::text
  FROM public.notifications n WHERE n.type = 'COIN_WITHDRAWAL_REQUEST' AND n.sender_user_id = pg_temp.u(2)
    AND n.user_id IN (pg_temp.u(5), pg_temp.u(6), pg_temp.u(8))), '5,6|true');
SELECT pg_temp.expect('une seule alerte par demande', pg_temp.ask(2, $q$SELECT public.notify_platform_admins('COIN_WITHDRAWAL_REQUEST', 'x',
  NULL, NULL, NULL, (SELECT id::text FROM public.coin_withdrawal_requests WHERE user_id = 'f9e30000-0000-4000-8000-000000000002'
  AND status = 'pending' AND amount_tokens = 4))::text$q$), '0');
SELECT pg_temp.expect('jamais pour la demande d''un autre', left(pg_temp.ask(3, $q$SELECT public.notify_platform_admins('COIN_WITHDRAWAL_REQUEST', 'x',
  NULL, NULL, NULL, (SELECT id::text FROM public.coin_withdrawal_requests WHERE user_id = 'f9e30000-0000-4000-8000-000000000002'
  AND status = 'pending' AND amount_tokens = 4))::text$q$), 5), '42501');

-- ---------------------------------------------------------------------------
-- 3. Remboursement d'une quête annulée : au prorata, par ses responsables
-- ---------------------------------------------------------------------------
-- Quête 1 : budget de 4 débité, financements prouvés de 5 (personne 2) puis 2 (personne 1), un financement sans débit
-- de 7 (personne 7) ; 8 crédits au séquestre (le reste a payé des tâches). Écrit par le propriétaire de la base.
INSERT INTO public.quests (id, title, created_by_user_id, owner_type, owner_id, is_draft, funding_type)
VALUES (pg_temp.q(1), 'Quête annulée (test)', pg_temp.u(1), 'USER', pg_temp.u(1)::text, false, 'CREDITS'),
       (pg_temp.q(2), 'Quête close (test)', pg_temp.u(1), 'USER', pg_temp.u(1)::text, false, 'CREDITS'),
       (pg_temp.q(3), 'Quête sans choix (test)', pg_temp.u(1), 'USER', pg_temp.u(1)::text, false, 'CREDITS');
UPDATE public.quests SET escrow_credits = 8, credit_budget_debited = 4 WHERE id = pg_temp.q(1);
UPDATE public.quests SET escrow_credits = 20, credit_budget_debited = 10 WHERE id = pg_temp.q(2);
UPDATE public.quests SET escrow_credits = 8, credit_budget_debited = 3 WHERE id = pg_temp.q(3);
WITH tx AS (
  INSERT INTO public.credit_transactions (user_id, type, amount, source, related_entity_type, related_entity_id)
  VALUES (pg_temp.u(2), 'SPENT_FEATURE', -5, 'QUEST_FUNDING', 'Quest', pg_temp.q(1)::text) RETURNING id)
INSERT INTO public.quest_funding (quest_id, funder_user_id, type, amount, status, debit_transaction_id, created_at)
SELECT pg_temp.q(1), pg_temp.u(2), 'CREDITS', 5, 'PAID', id, now() - interval '2 days' FROM tx;
WITH tx AS (
  INSERT INTO public.credit_transactions (user_id, type, amount, source, related_entity_type, related_entity_id)
  VALUES (pg_temp.u(1), 'SPENT_FEATURE', -2, 'QUEST_FUNDING', 'Quest', pg_temp.q(1)::text) RETURNING id)
INSERT INTO public.quest_funding (quest_id, funder_user_id, type, amount, status, debit_transaction_id, created_at)
SELECT pg_temp.q(1), pg_temp.u(1), 'CREDITS', 2, 'PAID', id, now() - interval '1 day' FROM tx;
INSERT INTO public.quest_funding (quest_id, funder_user_id, type, amount, status)
VALUES (pg_temp.q(1), pg_temp.u(7), 'CREDITS', 7, 'PAID');
WITH tx AS (
  INSERT INTO public.credit_transactions (user_id, type, amount, source, related_entity_type, related_entity_id)
  VALUES (pg_temp.u(2), 'SPENT_FEATURE', -6, 'QUEST_FUNDING', 'Quest', pg_temp.q(2)::text) RETURNING id)
INSERT INTO public.quest_funding (quest_id, funder_user_id, type, amount, status, debit_transaction_id)
SELECT pg_temp.q(2), pg_temp.u(2), 'CREDITS', 6, 'PAID', id FROM tx;
-- Registre écrit par le propriétaire de la base : 3 lead, 4 contributrice, sur les quêtes 1 et 2.
INSERT INTO public.quest_participants (quest_id, user_id, role, access_level, status)
SELECT q, u, r, l, 'ACTIVE' FROM (VALUES
  (pg_temp.q(1), pg_temp.u(3), 'ADMIN', 'lead'), (pg_temp.q(1), pg_temp.u(4), 'MEMBER', 'contributeur'),
  (pg_temp.q(2), pg_temp.u(3), 'ADMIN', 'lead'), (pg_temp.q(2), pg_temp.u(4), 'MEMBER', 'contributeur')) v(q, u, r, l);

SELECT pg_temp.expect('plan : 11 dus, 8 au séquestre, au prorata et aux plus forts restes', (SELECT string_agg(grp || ':' || amount || '>' || part, ',')
  FROM public.quest_credit_refund_plan(pg_temp.q(1), 8)), '1:5>4,1:2>1,2:4>3');
SELECT pg_temp.expect('plan : tout est couvert', (SELECT string_agg(grp || ':' || amount || '>' || part, ',')
  FROM public.quest_credit_refund_plan(pg_temp.q(1), 50)), '1:5>5,1:2>2,2:4>4');
SELECT pg_temp.expect('quête pas annulée', left(pg_temp.ask(3, format('SELECT public.refund_quest_funding(%L)::text', pg_temp.q(1))), 5), '22023');
UPDATE public.quests SET status = 'CANCELLED' WHERE id = pg_temp.q(1);
SELECT pg_temp.expect('une contributrice ne rembourse pas', left(pg_temp.ask(4, format('SELECT public.refund_quest_funding(%L)::text', pg_temp.q(1))), 5), '42501');
SELECT pg_temp.expect('un lead rembourse, au prorata', (SELECT
  r->>'refunded_count' || '/' || (r->>'refunded_total') || '/' || (r->>'creator_refunded') || '/' || (r->>'not_covered') || '/' || (r->>'escrow_left')
  FROM (SELECT pg_temp.ask(3, format('SELECT public.refund_quest_funding(%L)::text', pg_temp.q(1)))::jsonb r) x), '2/5/3/3/0');
SELECT pg_temp.expect('soldes : créatrice +1 +3, financeuse +4, financement sans débit rien', pg_temp.credits(1) || '/' || pg_temp.credits(2) || '/' || pg_temp.credits(7), '104/104/100');
SELECT pg_temp.expect('séquestre vide, budget réglé', (SELECT escrow_credits || '/' || credit_budget_settled FROM public.quests WHERE id = pg_temp.q(1)), '0/4');
SELECT pg_temp.expect('les personnes remboursées sont prévenues', (SELECT string_agg(right(user_id::text, 1) || ':' || (data->'i18n'->'params'->>'credits'), ',' ORDER BY user_id)
  FROM public.notifications WHERE type = 'QUEST_ESCROW' AND related_entity_id = pg_temp.q(1)::text), '1:4,2:4');
SELECT pg_temp.expect('second appel : rien de plus', (pg_temp.ask(5, format('SELECT public.refund_quest_funding(%L)::text', pg_temp.q(1))))::jsonb->>'already_done', 'true');

-- ---------------------------------------------------------------------------
-- 4. Reste du séquestre à la clôture
-- ---------------------------------------------------------------------------
UPDATE public.quests SET status = 'COMPLETED' WHERE id IN (pg_temp.q(2), pg_temp.q(3));
SELECT pg_temp.expect('clôture : 30 jours pour décider', (SELECT string_agg(status || ':' || (deadline - closed_at = interval '30 days')::text, ',' ORDER BY quest_id)
  FROM public.quest_escrow_remainders WHERE quest_id IN (pg_temp.q(2), pg_temp.q(3))), 'pending:true,pending:true');
SELECT pg_temp.expect('état : adossé, non adossé, bénéficiaires sans soi-même', (SELECT
  (r->>'escrow_credits') || '/' || (r->>'backed') || '/' || (r->>'unbacked') || '/' || (r->>'can_decide') || '/' || (r->'recipients'->0->>'user_id')
  FROM (SELECT pg_temp.ask(3, format('SELECT public.quest_escrow_remainder(%L)::text', pg_temp.q(2)))::jsonb r) x),
  '20/16/4/true/' || pg_temp.u(4)::text);
SELECT pg_temp.expect('état refusé à une contributrice', left(pg_temp.ask(4, format('SELECT public.quest_escrow_remainder(%L)::text', pg_temp.q(2))), 5), '42501');
SELECT pg_temp.expect('« À traiter » du lead', pg_temp.ask(3, format(
  $q$SELECT count(*)::text FROM public.home_pending_actions() WHERE kind = 'quest_escrow_remainder' AND context_id = %L$q$, pg_temp.q(2))), '1');
SELECT pg_temp.expect('rien pour la contributrice', pg_temp.ask(4,
  $q$SELECT count(*)::text FROM public.home_pending_actions() WHERE kind = 'quest_escrow_remainder'$q$), '0');
SELECT pg_temp.expect('la table ne s''écrit pas depuis un compte', left(pg_temp.ask(3,
  $q$WITH u AS (UPDATE public.quest_escrow_remainders SET status = 'returned' RETURNING 1) SELECT count(*)::text FROM u$q$), 5), '42501');

-- J+0 puis J+25, par l'échéance (aucun compte).
SELECT pg_temp.expect('J+0', (public.settle_quest_escrow_remainders())->>'started', '2');
SELECT pg_temp.expect('créatrice et lead prévenus', (SELECT string_agg(right(user_id::text, 1), ',' ORDER BY user_id) FROM public.notifications
  WHERE data->'i18n'->>'key' = 'questEscrowRemainderOpen' AND related_entity_id = pg_temp.q(2)::text), '1,3');
SELECT pg_temp.expect('rejoué : rien', ((public.settle_quest_escrow_remainders()) = '{"started": 0, "reminded": 0, "returned": 0}'::jsonb)::text, 'true');
UPDATE public.quest_escrow_remainders SET closed_at = closed_at - interval '26 days', deadline = deadline - interval '26 days'
WHERE quest_id = pg_temp.q(2);
SELECT pg_temp.expect('J+25', (public.settle_quest_escrow_remainders())->>'reminded', '1');

-- Décision du lead sur la quête 2 : 20 au séquestre, 16 adossés (budget 10, financement 6), 4 non adossés.
SELECT pg_temp.expect('se payer soi-même refusé', left(pg_temp.ask(3, format(
  $q$SELECT public.decide_quest_escrow_remainder(%L, 'distribute', '[{"user_id":"%s","credits":3}]', 'f9e30000-0000-4000-8000-0000000000d1')::text$q$,
  pg_temp.q(2), pg_temp.u(3))), 5), '42501');
SELECT pg_temp.expect('personne extérieure refusée comme bénéficiaire', left(pg_temp.ask(3, format(
  $q$SELECT public.decide_quest_escrow_remainder(%L, 'distribute', '[{"user_id":"%s","credits":3}]', 'f9e30000-0000-4000-8000-0000000000d1')::text$q$,
  pg_temp.q(2), pg_temp.u(7))), 5), '42501');
SELECT pg_temp.expect('crédits entiers seulement', left(pg_temp.ask(3, format(
  $q$SELECT public.decide_quest_escrow_remainder(%L, 'distribute', '[{"user_id":"%s","credits":2.5}]', 'f9e30000-0000-4000-8000-0000000000d1')::text$q$,
  pg_temp.q(2), pg_temp.u(4))), 5), '22023');
SELECT pg_temp.expect('pas plus que le séquestre', left(pg_temp.ask(3, format(
  $q$SELECT public.decide_quest_escrow_remainder(%L, 'distribute', '[{"user_id":"%s","credits":21}]', 'f9e30000-0000-4000-8000-0000000000d1')::text$q$,
  pg_temp.q(2), pg_temp.u(4))), 5), '22023');
SELECT pg_temp.expect('une contributrice ne décide pas', left(pg_temp.ask(4, format(
  $q$SELECT public.decide_quest_escrow_remainder(%L, 'return', NULL, 'f9e30000-0000-4000-8000-0000000000d1')::text$q$, pg_temp.q(2))), 5), '42501');
-- 8 à la contributrice ; reste 12, prorata de 16 dus : budget 7,5, financeuse 4,5 → 7 et 4, le crédit restant à la
-- financeuse (à égalité, financeurs d'abord).
SELECT pg_temp.expect('distribuer 8, rendre le reste au prorata', (SELECT
  (r->>'distributed') || '/' || (r->>'refunded_total') || '/' || (r->>'creator_refunded') || '/' || (r->>'not_covered') || '/' || (r->>'escrow_left')
  FROM (SELECT pg_temp.ask(3, format(
    $q$SELECT public.decide_quest_escrow_remainder(%L, 'distribute', '[{"user_id":"%s","credits":8}]', 'f9e30000-0000-4000-8000-0000000000d1')::text$q$,
    pg_temp.q(2), pg_temp.u(4)))::jsonb r) x), '8/5/7/4/0');
SELECT pg_temp.expect('soldes : contributrice +8, financeuse +5, créatrice +7', pg_temp.credits(4) || '/' || pg_temp.credits(2) || '/' || pg_temp.credits(1), '108/109/111');
SELECT pg_temp.expect('même demande : rejouée', (pg_temp.ask(3, format(
  $q$SELECT public.decide_quest_escrow_remainder(%L, 'distribute', '[{"user_id":"%s","credits":8}]', 'f9e30000-0000-4000-8000-0000000000d1')::text$q$,
  pg_temp.q(2), pg_temp.u(4))))::jsonb->>'already_done', 'true');
SELECT pg_temp.expect('autre demande : déjà décidé', left(pg_temp.ask(1, format(
  $q$SELECT public.decide_quest_escrow_remainder(%L, 'return', NULL, 'f9e30000-0000-4000-8000-0000000000d2')::text$q$, pg_temp.q(2))), 5), '22023');
SELECT pg_temp.expect('la contributrice est prévenue', (SELECT count(*)::text FROM public.notifications
  WHERE user_id = pg_temp.u(4) AND data->'i18n'->>'key' = 'questEscrowCreditsDistributed'), '1');

-- Quête 3 : sans choix au bout de 30 jours, rendue d'elle-même ; ses 5 crédits non adossés restent.
UPDATE public.quest_escrow_remainders SET closed_at = closed_at - interval '31 days', deadline = deadline - interval '31 days'
WHERE quest_id = pg_temp.q(3);
SELECT pg_temp.expect('J+30', (public.settle_quest_escrow_remainders())->>'returned', '1');
SELECT pg_temp.expect('rendu : le budget à la créatrice, le non adossé reste', (SELECT x.status || ':' || q.escrow_credits || ':' || (x.result->>'creator_refunded')
  FROM public.quest_escrow_remainders x JOIN public.quests q ON q.id = x.quest_id WHERE x.quest_id = pg_temp.q(3)), 'auto_returned:5:3');
SELECT pg_temp.expect('créatrice prévenue, sans auteur', (SELECT count(*)::text FROM public.notifications
  WHERE user_id = pg_temp.u(1) AND sender_user_id IS NULL AND data->'i18n'->>'key' = 'questEscrowRefunded'
    AND related_entity_id = pg_temp.q(3)::text), '1');

-- ---------------------------------------------------------------------------
-- 5. Liste des séquestres pour les admins de la plateforme
-- ---------------------------------------------------------------------------
SELECT pg_temp.expect('admin : part adossée et non adossée', pg_temp.ask(5, format(
  $q$SELECT escrow_credits || ':' || backed || ':' || unbacked || ':' || remainder_status FROM public.admin_quest_credit_escrows() WHERE quest_id = %L$q$,
  pg_temp.q(3))), '5:0:5:auto_returned');
SELECT pg_temp.expect('refusée à un compte', left(pg_temp.ask(3, $q$SELECT count(*)::text FROM public.admin_quest_credit_escrows()$q$), 5), '42501');

ROLLBACK;
