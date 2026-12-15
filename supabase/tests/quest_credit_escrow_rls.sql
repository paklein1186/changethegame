-- Séquestre en crédits : financement par un vrai débit, remboursement de ce qui a été débité, une fois
-- (20270119180000_quest_credit_escrow_funding.sql ; remboursement au prorata depuis 20270119230000).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/quest_credit_escrow_rls.sql
-- À lancer sur une base locale ou de préproduction à jour des migrations. Transaction annulée à la fin : rien n'est
-- écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
-- 1 personne qui a créé les quêtes · 2 financeuse · 3 personne extérieure (dépenses, écritures directes)
INSERT INTO auth.users (id, email, aud, role)
SELECT ('f9c20000-0000-4000-8000-00000000000' || n)::uuid, 'x' || n || '@credit-escrow.test', 'authenticated', 'authenticated'
FROM generate_series(1, 3) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@credit-escrow.test' ON CONFLICT DO NOTHING;
UPDATE public.profiles SET credits_balance = 20 WHERE user_id IN (
  'f9c20000-0000-4000-8000-000000000001', 'f9c20000-0000-4000-8000-000000000002', 'f9c20000-0000-4000-8000-000000000003');

-- Quête A : brouillon à budget de 4, campagne en crédits active ; une campagne close et une campagne d'une autre quête.
-- Quête B : publiée, séquestre de 7 crédits écrit ici par le propriétaire de la base, sans aucun débit inscrit (comme
-- l'ancien écran), et une ligne quest_funding sans débit (ancienne insertion directe).
INSERT INTO public.quests (id, title, created_by_user_id, owner_type, owner_id, is_draft, funding_type, credit_budget) VALUES
  ('f9c20000-0000-4000-8000-0000000000a1', 'Quête financée (test)', 'f9c20000-0000-4000-8000-000000000001',
   'USER', 'f9c20000-0000-4000-8000-000000000001', true, 'CREDITS', 4),
  ('f9c20000-0000-4000-8000-0000000000a2', 'Quête ancienne (test)', 'f9c20000-0000-4000-8000-000000000001',
   'USER', 'f9c20000-0000-4000-8000-000000000001', false, 'CREDITS', 0);
UPDATE public.quests SET escrow_credits = 7 WHERE id = 'f9c20000-0000-4000-8000-0000000000a2';
INSERT INTO public.quest_funding (quest_id, funder_user_id, type, amount, status) VALUES
  ('f9c20000-0000-4000-8000-0000000000a2', 'f9c20000-0000-4000-8000-000000000003', 'CREDITS', 7, 'PAID');
INSERT INTO public.quest_campaigns (id, quest_id, title, goal_amount, type, status, created_by_user_id) VALUES
  ('f9c20000-0000-4000-8000-0000000000c1', 'f9c20000-0000-4000-8000-0000000000a1', 'Campagne active', 100, 'CREDITS', 'ACTIVE',
   'f9c20000-0000-4000-8000-000000000001'),
  ('f9c20000-0000-4000-8000-0000000000c2', 'f9c20000-0000-4000-8000-0000000000a1', 'Campagne close', 100, 'CREDITS', 'COMPLETED',
   'f9c20000-0000-4000-8000-000000000001'),
  ('f9c20000-0000-4000-8000-0000000000c3', 'f9c20000-0000-4000-8000-0000000000a2', 'Campagne d''une autre quête', 100, 'CREDITS', 'ACTIVE',
   'f9c20000-0000-4000-8000-000000000001');

CREATE FUNCTION pg_temp.ask(n int, q text, p_role text DEFAULT 'authenticated') RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  IF p_role = 'authenticated' THEN
    PERFORM set_config('request.jwt.claims', format('{"sub":"f9c20000-0000-4000-8000-00000000000%s","role":"authenticated"}', n), true);
    SET LOCAL ROLE authenticated;
  ELSE
    PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
    SET LOCAL ROLE anon;
  END IF;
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
CREATE FUNCTION pg_temp.can(p_role text, p_name text) RETURNS text LANGUAGE sql AS $$
  SELECT CASE WHEN bool_or(has_function_privilege(p_role, p.oid, 'EXECUTE')) THEN 'oui' ELSE 'non' END
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = p_name
$$;
CREATE FUNCTION pg_temp.balance(n int) RETURNS text LANGUAGE sql AS $$
  SELECT credits_balance::text FROM public.profiles WHERE user_id = ('f9c20000-0000-4000-8000-00000000000' || n)::uuid
$$;
CREATE FUNCTION pg_temp.escrow(q text DEFAULT 'a1') RETURNS text LANGUAGE sql AS $$
  SELECT escrow_credits::text FROM public.quests WHERE id = ('f9c20000-0000-4000-8000-0000000000' || q)::uuid
$$;
CREATE FUNCTION pg_temp.fund(n int, campaign text, amount int, request text) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.ask(n, format($q$SELECT public.fund_quest_credits('f9c20000-0000-4000-8000-0000000000a1',
    'f9c20000-0000-4000-8000-0000000000%s', %s, 'f9c20000-0000-4000-8000-0000000000%s')::text$q$, campaign, amount, request))
$$;

-- ---------------------------------------------------------------------------
-- 1. Droits d'exécution et écritures directes
-- ---------------------------------------------------------------------------
SELECT pg_temp.expect(f || ' : visiteur', pg_temp.can('anon', f), 'non'),
       pg_temp.expect(f || ' : compte connecté', pg_temp.can('authenticated', f), 'oui')
FROM unnest(ARRAY['fund_quest_credits', 'refund_quest_funding', 'spend_user_credits']) f;

SELECT pg_temp.expect('un compte n''insère plus de financement lui-même', left(pg_temp.ask(3,
  $q$INSERT INTO public.quest_funding (quest_id, funder_user_id, type, amount, status)
     VALUES ('f9c20000-0000-4000-8000-0000000000a1', 'f9c20000-0000-4000-8000-000000000003', 'CREDITS', 50, 'PAID') RETURNING id::text$q$), 5), '42501');
SELECT pg_temp.expect('ni ne réécrit un financement', left(pg_temp.ask(1,
  $q$WITH u AS (UPDATE public.quest_funding SET refunded_at = NULL, amount = 500
     WHERE quest_id = 'f9c20000-0000-4000-8000-0000000000a2' RETURNING 1) SELECT count(*)::text FROM u$q$), 5), '42501');
SELECT pg_temp.expect('le budget débité ne s''écrit pas depuis le navigateur', left(pg_temp.ask(1,
  $q$WITH u AS (UPDATE public.quests SET credit_budget_debited = 1000 WHERE id = 'f9c20000-0000-4000-8000-0000000000a2' RETURNING 1)
     SELECT count(*)::text FROM u$q$), 5), '42501');

-- ---------------------------------------------------------------------------
-- 2. spend_user_credits débite vraiment, jamais au-delà du solde, jamais vers le haut
-- ---------------------------------------------------------------------------
SELECT pg_temp.expect('dépense de 3 crédits', pg_temp.ask(3,
  $q$SELECT 'fait' FROM public.spend_user_credits(3, 'SPENT_FEATURE', 'test')$q$), 'fait');
SELECT pg_temp.expect('le solde de la personne connectée baisse vraiment', pg_temp.balance(3), '17');
SELECT pg_temp.expect('montant négatif refusé', left(pg_temp.ask(3,
  $q$SELECT 'fait' FROM public.spend_user_credits(-50, 'SPENT_FEATURE', 'test')$q$), 5), '22023');
SELECT pg_temp.expect('au-delà du solde refusé', left(pg_temp.ask(3,
  $q$SELECT 'fait' FROM public.spend_user_credits(500, 'SPENT_FEATURE', 'test')$q$), 5), 'P0001');
SELECT pg_temp.expect('solde inchangé après les refus', pg_temp.balance(3), '17');
SELECT pg_temp.expect('elle ne remonte pas son solde à la main', pg_temp.ask(3,
  $q$WITH u AS (UPDATE public.profiles SET credits_balance = 500 WHERE user_id = 'f9c20000-0000-4000-8000-000000000003' RETURNING credits_balance)
     SELECT credits_balance::text FROM u$q$), '17');

-- ---------------------------------------------------------------------------
-- 3. Publication : le budget est vraiment débité et inscrit sur la quête
-- ---------------------------------------------------------------------------
SELECT pg_temp.expect('publication par la personne qui a créé la quête : le budget passe au séquestre', pg_temp.ask(1,
  $q$UPDATE public.quests SET is_draft = false WHERE id = 'f9c20000-0000-4000-8000-0000000000a1' RETURNING escrow_credits::text$q$), '4');
SELECT pg_temp.expect('son solde est vraiment débité', pg_temp.balance(1), '16');
SELECT pg_temp.expect('budget débité inscrit', (SELECT credit_budget_debited::text FROM public.quests
  WHERE id = 'f9c20000-0000-4000-8000-0000000000a1'), '4');

-- ---------------------------------------------------------------------------
-- 4. Financer : campagne active de la quête, vrai débit, séquestre, une seule fois par demande
-- ---------------------------------------------------------------------------
SELECT pg_temp.expect('campagne close refusée', left(pg_temp.fund(2, 'c2', 5, 'd1'), 5), '22023');
SELECT pg_temp.expect('campagne d''une autre quête refusée', left(pg_temp.fund(2, 'c3', 5, 'd1'), 5), '22023');
SELECT pg_temp.expect('montant nul refusé', left(pg_temp.fund(2, 'c1', 0, 'd1'), 5), '22023');
SELECT pg_temp.expect('au-delà du solde refusé', left(pg_temp.fund(2, 'c1', 500, 'd1'), 5), '22023');
SELECT pg_temp.expect('visiteur refusé', left(pg_temp.ask(0,
  $q$SELECT public.fund_quest_credits('f9c20000-0000-4000-8000-0000000000a1', 'f9c20000-0000-4000-8000-0000000000c1', 5,
     'f9c20000-0000-4000-8000-0000000000d9')::text$q$, 'anon'), 5), '42501');
SELECT pg_temp.expect('rien n''a bougé', pg_temp.balance(2) || '/' || pg_temp.escrow(), '20/4');

SELECT pg_temp.expect('la financeuse apporte 5 crédits', (pg_temp.fund(2, 'c1', 5, 'd1'))::jsonb->>'already_done', 'false');
SELECT pg_temp.expect('son solde est vraiment débité', pg_temp.balance(2), '15');
SELECT pg_temp.expect('le séquestre reçoit les 5 crédits', pg_temp.escrow(), '9');
SELECT pg_temp.expect('la campagne compte les 5 crédits', (SELECT raised_amount::int::text FROM public.quest_campaigns
  WHERE id = 'f9c20000-0000-4000-8000-0000000000c1'), '5');
SELECT pg_temp.expect('le financement porte sa transaction de débit', (SELECT count(*)::text FROM public.quest_funding f
  JOIN public.credit_transactions t ON t.id = f.debit_transaction_id
  WHERE f.quest_id = 'f9c20000-0000-4000-8000-0000000000a1' AND t.amount = -5 AND t.source = 'QUEST_FUNDING'), '1');
SELECT pg_temp.expect('même demande : rien de plus', (pg_temp.fund(2, 'c1', 5, 'd1'))::jsonb->>'already_done', 'true');
SELECT pg_temp.expect('pas de second débit', pg_temp.balance(2) || '/' || pg_temp.escrow(), '15/9');
SELECT pg_temp.expect('la créatrice de la quête peut être prévenue', left(pg_temp.ask(2,
  $q$SELECT public.notify_quest_funded((SELECT id FROM public.quest_funding
     WHERE quest_id = 'f9c20000-0000-4000-8000-0000000000a1' AND funder_user_id = 'f9c20000-0000-4000-8000-000000000002'))::text$q$), 1), '{');
SELECT pg_temp.expect('la personne qui a créé la quête finance aussi, par la même fonction',
  (pg_temp.fund(1, 'c1', 2, 'd2'))::jsonb->>'already_done', 'false');
SELECT pg_temp.expect('son solde baisse de 2', pg_temp.balance(1), '14');
SELECT pg_temp.expect('séquestre : budget 4 + 5 + 2', pg_temp.escrow(), '11');

-- ---------------------------------------------------------------------------
-- 5. Rembourser : quête annulée, par sa créatrice, ce qui a été débité, une fois
-- ---------------------------------------------------------------------------
SELECT pg_temp.expect('quête pas annulée', left(pg_temp.ask(1,
  $q$SELECT public.refund_quest_funding('f9c20000-0000-4000-8000-0000000000a1')::text$q$), 5), '22023');
UPDATE public.quests SET status = 'CANCELLED' WHERE id IN ('f9c20000-0000-4000-8000-0000000000a1', 'f9c20000-0000-4000-8000-0000000000a2');
SELECT pg_temp.expect('une personne extérieure ne rembourse pas', left(pg_temp.ask(3,
  $q$SELECT public.refund_quest_funding('f9c20000-0000-4000-8000-0000000000a1')::text$q$), 5), '42501');
SELECT pg_temp.expect('quête annulée : plus de financement', left(pg_temp.fund(2, 'c1', 1, 'd3'), 5), '22023');

-- Une partie du séquestre a déjà payé des tâches (simulé ici par le propriétaire de la base) : 11 → 8.
UPDATE public.quests SET escrow_credits = 8 WHERE id = 'f9c20000-0000-4000-8000-0000000000a1';
-- Au prorata (20270119230000) : 11 dus (5 de la financeuse, 2 de la créatrice, 4 de budget), 8 au séquestre :
-- 5 × 8 / 11 = 3,6 → 3 ; 2 × 8 / 11 = 1,5 → 1 ; 4 × 8 / 11 = 2,9 → 2 ; les deux crédits restants aux plus forts restes
-- (budget, financeuse) : 4 / 1 / 3.
SELECT pg_temp.expect('remboursement au prorata entre financeuses et budget, au plus le séquestre', (SELECT
  r->>'refunded_count' || '/' || (r->>'refunded_total') || '/' || (r->>'creator_refunded') || '/' || (r->>'not_covered') || '/' || (r->>'escrow_left')
  FROM (SELECT pg_temp.ask(1, $q$SELECT public.refund_quest_funding('f9c20000-0000-4000-8000-0000000000a1')::text$q$)::jsonb r) x),
  '2/5/3/3/0');
SELECT pg_temp.expect('la financeuse retrouve 4 de ses 5 crédits', pg_temp.balance(2), '19');
SELECT pg_temp.expect('la créatrice retrouve 1 de ses 2 crédits apportés et 3 crédits de budget (3 non couverts)', pg_temp.balance(1), '18');
SELECT pg_temp.expect('le séquestre ne baisse que de ce qui est rendu', pg_temp.escrow(), '0');
SELECT pg_temp.expect('second appel : rien de plus', (pg_temp.ask(1,
  $q$SELECT public.refund_quest_funding('f9c20000-0000-4000-8000-0000000000a1')::text$q$))::jsonb->>'already_done', 'true');
SELECT pg_temp.expect('aucun second remboursement', pg_temp.balance(2) || '/' || pg_temp.balance(1), '19/18');

-- Quête B : un financement sans débit inscrit n'est pas remboursé, et le séquestre non adossé reste.
SELECT pg_temp.expect('séquestre sans débit inscrit : rien n''est rendu', (SELECT
  (r->>'refunded_total') || '/' || (r->>'creator_refunded') || '/' || (r->>'escrow_left')
  FROM (SELECT pg_temp.ask(1, $q$SELECT public.refund_quest_funding('f9c20000-0000-4000-8000-0000000000a2')::text$q$)::jsonb r) x), '0/0/7');
SELECT pg_temp.expect('la personne 3 n''est pas remboursée de ce qu''elle n''a pas payé', pg_temp.balance(3), '17');
SELECT pg_temp.expect('le séquestre de la quête B reste à 7', pg_temp.escrow('a2'), '7');

ROLLBACK;
