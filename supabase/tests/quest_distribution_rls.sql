-- Mise en séquestre et distribution d'une quête (20270113200000_quest_distribution.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/quest_distribution_rls.sql
-- À lancer sur une base locale ou de préproduction. Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
-- 1 responsable (créatrice) · 2 contributrice inscrite · 3 contribution vérifiée, hors registre
-- 4 suivi seulement · 5 inconnue · 6 membre de l'équipe (pas responsable)
INSERT INTO auth.users (id, email, aud, role)
SELECT ('f9600000-0000-4000-8000-00000000000' || n)::uuid, 'd' || n || '@distribution.test', 'authenticated', 'authenticated' FROM generate_series(1, 6) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@distribution.test' ON CONFLICT DO NOTHING;
UPDATE public.profiles SET coins_balance = 1000 WHERE user_id = 'f9600000-0000-4000-8000-000000000001';
INSERT INTO public.ctg_wallets (user_id, balance, lifetime_earned)
VALUES ('f9600000-0000-4000-8000-000000000001', 500, 500)
ON CONFLICT (user_id) DO UPDATE SET balance = 500;
INSERT INTO public.quests (id, title, created_by_user_id)
VALUES ('f9600000-0000-4000-8000-0000000000a1', 'Quête de test (distribution)', 'f9600000-0000-4000-8000-000000000001');
INSERT INTO public.quest_participants (quest_id, user_id, access_level)
VALUES ('f9600000-0000-4000-8000-0000000000a1', 'f9600000-0000-4000-8000-000000000002', 'contributeur'),
  ('f9600000-0000-4000-8000-0000000000a1', 'f9600000-0000-4000-8000-000000000004', 'suivi'),
  ('f9600000-0000-4000-8000-0000000000a1', 'f9600000-0000-4000-8000-000000000006', 'equipe');
INSERT INTO public.contribution_logs (title, user_id, quest_id, status)
VALUES ('Travail vérifié', 'f9600000-0000-4000-8000-000000000003', 'f9600000-0000-4000-8000-0000000000a1', 'verified');

CREATE FUNCTION pg_temp.ask(n int, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', format('{"sub":"f9600000-0000-4000-8000-00000000000%s","role":"authenticated"}', n), true);
  SET LOCAL ROLE authenticated;
  BEGIN
    EXECUTE q INTO v_out;
  EXCEPTION WHEN OTHERS THEN v_out := CASE WHEN SQLSTATE = '22023' THEN SQLERRM ELSE SQLSTATE END;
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
CREATE FUNCTION pg_temp.user(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('f9600000-0000-4000-8000-00000000000' || n)::uuid $$;
-- La personne n met en séquestre (rend already_done, ou l'erreur).
CREATE FUNCTION pg_temp.fund(n int, p_currency text, p_amount numeric, p_req text) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.ask(n, format('SELECT x->>''already_done'' FROM public.fund_quest_escrow(%L::uuid, %L, %s, %L::uuid) AS x',
    'f9600000-0000-4000-8000-0000000000a1', p_currency, p_amount, 'f9600000-0000-4000-8000-0000000000' || p_req))
$$;
-- La personne n distribue (rend already_done, ou l'erreur).
CREATE FUNCTION pg_temp.dist(n int, p_currency text, p_recipients text, p_req text) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.ask(n, format('SELECT x->>''already_done'' FROM public.distribute_quest_escrow(%L::uuid, ''manual'', %L, %L::jsonb, %L::uuid) AS x',
    'f9600000-0000-4000-8000-0000000000a1', p_currency, p_recipients, 'f9600000-0000-4000-8000-0000000000' || p_req))
$$;
CREATE FUNCTION pg_temp.coins(n int) RETURNS text LANGUAGE sql AS $$ SELECT trim_scale(coins_balance)::text FROM public.profiles WHERE user_id = pg_temp.user(n) $$;
CREATE FUNCTION pg_temp.ctg(n int) RETURNS text LANGUAGE sql AS $$
  SELECT coalesce((SELECT trim_scale(balance)::text FROM public.ctg_wallets WHERE user_id = pg_temp.user(n)), '0') || ' / profil ' ||
         (SELECT trim_scale(ctg_balance)::text FROM public.profiles WHERE user_id = pg_temp.user(n))
$$;
CREATE FUNCTION pg_temp.escrow() RETURNS text LANGUAGE sql AS $$
  SELECT trim_scale(coins_escrow)::text || ' Coins ' || coins_escrow_status || ' / ' || trim_scale(ctg_escrow)::text || ' CTG ' || ctg_escrow_status
  FROM public.quests WHERE id = 'f9600000-0000-4000-8000-0000000000a1'
$$;

-- Rattrapage des $CTG mis en séquestre sans débit par l'ancien écran (décision de PA : débiter le financeur)
-- b1 : 100 financés par 6 (solde 80), l'ancien écran en a déjà fait sortir 40 → 60 débités, séquestre 60
-- b2 : 50 financés par 4 (solde 10) → 10 débités, séquestre ramené à 10
-- b3 : 30 en séquestre sans aucun financement → séquestre remis à zéro
INSERT INTO public.ctg_wallets (user_id, balance) VALUES (pg_temp.user(6), 80), (pg_temp.user(4), 10)
ON CONFLICT (user_id) DO UPDATE SET balance = EXCLUDED.balance;
INSERT INTO public.quests (id, title, created_by_user_id, ctg_escrow, ctg_escrow_status) VALUES
  ('f9600000-0000-4000-8000-0000000000b1', 'Ancienne quête 1', pg_temp.user(1), 60, 'active'),
  ('f9600000-0000-4000-8000-0000000000b2', 'Ancienne quête 2', pg_temp.user(1), 50, 'active'),
  ('f9600000-0000-4000-8000-0000000000b3', 'Ancienne quête 3', pg_temp.user(1), 30, 'active');
INSERT INTO public.quest_funding_contributions (quest_id, funder_user_id, currency, amount) VALUES
  ('f9600000-0000-4000-8000-0000000000b1', pg_temp.user(6), 'ctg', 100),
  ('f9600000-0000-4000-8000-0000000000b2', pg_temp.user(4), 'ctg', 50);
SELECT public.backfill_quest_ctg_escrow();
CREATE FUNCTION pg_temp.backfill_state() RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.ctg(6) || ' | ' || pg_temp.ctg(4) || ' | ' || (SELECT string_agg(trim_scale(ctg_escrow)::text || ' ' || ctg_escrow_status, ', ' ORDER BY id)
    FROM public.quests WHERE id IN ('f9600000-0000-4000-8000-0000000000b1', 'f9600000-0000-4000-8000-0000000000b2', 'f9600000-0000-4000-8000-0000000000b3'))
$$;
SELECT pg_temp.expect('le rattrapage débite chaque financeur de sa part, dans la limite de son solde',
  pg_temp.backfill_state(), '20 / profil 20 | 0 / profil 0 | 60 active, 10 active, 0 idle');
SELECT pg_temp.expect('les débits du rattrapage sont inscrits',
  (SELECT string_agg(trim_scale(amount)::text, ',' ORDER BY amount) FROM public.ctg_transactions WHERE reward_key LIKE 'quest_escrow_backfill:%'
     AND related_entity_id IN ('f9600000-0000-4000-8000-0000000000b1', 'f9600000-0000-4000-8000-0000000000b2')), '-60,-10');
SELECT public.backfill_quest_ctg_escrow();
SELECT pg_temp.expect('le rattrapage ne débite pas deux fois', pg_temp.backfill_state(), '20 / profil 20 | 0 / profil 0 | 60 active, 10 active, 0 idle');
SELECT pg_temp.expect('personne d''autre ne lance le rattrapage',
  (SELECT CASE WHEN has_function_privilege('authenticated', 'public.backfill_quest_ctg_escrow()', 'EXECUTE') THEN 'oui' ELSE 'non' END), 'non');

-- Coins que l'ancien écran a fait sortir du séquestre sans les verser (décision de PA : les remettre)
-- c1 : 300 débités ; distribution de 200 dont 100 versés (au financeur, qui se les était distribués) → 100 remis, séquestre 200
-- c2 : 100 débités ; distribution de 100 jamais versée, séquestre libéré → 100 remis, séquestre 100
-- c3 : séquestre ancien sans débit inscrit ; distribution de 50 non versée → rien remis (pas de Coins débités)
-- c4 : 100 débités ; distribution de 80 non versée, mais séquestre déjà à 50 → 50 remis seulement (plafond)
INSERT INTO public.quests (id, title, created_by_user_id, coins_escrow, coins_escrow_status) VALUES
  ('f9600000-0000-4000-8000-0000000000c1', 'Ancienne quête Coins 1', pg_temp.user(1), 100, 'active'),
  ('f9600000-0000-4000-8000-0000000000c2', 'Ancienne quête Coins 2', pg_temp.user(1), 0, 'released'),
  ('f9600000-0000-4000-8000-0000000000c3', 'Ancienne quête Coins 3', pg_temp.user(1), 0, 'released'),
  ('f9600000-0000-4000-8000-0000000000c4', 'Ancienne quête Coins 4', pg_temp.user(1), 50, 'active');
INSERT INTO public.coin_transactions (user_id, amount, type, quest_id, source) VALUES
  (pg_temp.user(6), -300, 'QUEST_BUDGET_ALLOCATED', 'f9600000-0000-4000-8000-0000000000c1', 'Quest budget: Ancienne quête Coins 1'),
  (pg_temp.user(6), 100, 'QUEST_DISTRIBUTION', 'f9600000-0000-4000-8000-0000000000c1', 'quest_distribution:undefined'),
  (pg_temp.user(6), -100, 'QUEST_BUDGET_ALLOCATED', 'f9600000-0000-4000-8000-0000000000c2', NULL),
  (pg_temp.user(6), -100, 'QUEST_BUDGET_ALLOCATED', 'f9600000-0000-4000-8000-0000000000c4', NULL);
INSERT INTO public.activity_log (actor_user_id, action_type, target_type, target_id, target_name, metadata) VALUES
  (pg_temp.user(1), 'quest_distribution', 'quest', 'f9600000-0000-4000-8000-0000000000c1', 'Ancienne quête Coins 1', '{"mode":"equal","total_coins":200,"total_ctg":0}'),
  (pg_temp.user(1), 'quest_distribution', 'quest', 'f9600000-0000-4000-8000-0000000000c2', 'Ancienne quête Coins 2', '{"mode":"manual","total_coins":60,"total_ctg":0}'),
  (pg_temp.user(1), 'quest_distribution', 'quest', 'f9600000-0000-4000-8000-0000000000c2', 'Ancienne quête Coins 2', '{"mode":"manual","total_coins":40,"total_ctg":0}'),
  (pg_temp.user(1), 'quest_distribution', 'quest', 'f9600000-0000-4000-8000-0000000000c3', 'Ancienne quête Coins 3', '{"mode":"equal","total_coins":50,"total_ctg":0}'),
  (pg_temp.user(1), 'quest_distribution', 'quest', 'f9600000-0000-4000-8000-0000000000c4', 'Ancienne quête Coins 4', '{"mode":"equal","total_coins":80,"total_ctg":0}');
SELECT pg_temp.expect('la remise rend ce qui a été débité et jamais versé',
  (SELECT x::text FROM public.restore_quest_coins_escrow() AS x), '{"quests": 4, "coins_restored": 250}');
CREATE FUNCTION pg_temp.restore_state() RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(trim_scale(coins_escrow)::text || ' ' || coins_escrow_status, ', ' ORDER BY id) FROM public.quests
  WHERE id IN ('f9600000-0000-4000-8000-0000000000c1', 'f9600000-0000-4000-8000-0000000000c2',
               'f9600000-0000-4000-8000-0000000000c3', 'f9600000-0000-4000-8000-0000000000c4')
$$;
SELECT pg_temp.expect('séquestres en Coins après la remise', pg_temp.restore_state(), '200 active, 100 active, 0 released, 100 active');
SELECT pg_temp.expect('chaque quête traitée est notée',
  (SELECT string_agg(distributions || ':' || trim_scale(coins_lost) || '-' || trim_scale(coins_paid) || '→' || trim_scale(coins_restored), ' ' ORDER BY quest_id)
   FROM public.quest_escrow_restorations WHERE quest_id::text LIKE 'f9600000-0000-4000-8000-0000000000c%'),
  '1:200-100→100 2:100-0→100 1:50-0→0 1:80-0→50');
SELECT pg_temp.expect('aucun solde ne bouge', pg_temp.coins(1) || ' / ' || pg_temp.coins(6), '1000 / 0');
INSERT INTO public.activity_log (actor_user_id, action_type, target_type, target_id, target_name, metadata) VALUES
  (pg_temp.user(1), 'quest_distribution', 'quest', 'f9600000-0000-4000-8000-0000000000c2', 'Ancienne quête Coins 2', '{"mode":"manual","total_coins":30,"total_ctg":0}');
SELECT pg_temp.expect('une seconde exécution ne remet rien, même avec une ligne de journal en plus',
  (SELECT x::text FROM public.restore_quest_coins_escrow() AS x) || ' | ' || pg_temp.restore_state(),
  '{"quests": 0, "coins_restored": 0} | 200 active, 100 active, 0 released, 100 active');
SELECT pg_temp.expect('personne d''autre ne lance la remise ni ne lit son relevé',
  (SELECT CASE WHEN has_function_privilege('authenticated', 'public.restore_quest_coins_escrow()', 'EXECUTE')
                 OR has_table_privilege('authenticated', 'public.quest_escrow_restorations', 'SELECT') THEN 'oui' ELSE 'non' END), 'non');

-- Droits
SELECT pg_temp.expect('un visiteur non connecté ne distribue pas',
  (SELECT CASE WHEN has_function_privilege('anon', 'public.distribute_quest_escrow(uuid, text, text, jsonb, uuid)', 'EXECUTE') THEN 'oui' ELSE 'non' END), 'non');
SELECT pg_temp.expect('un visiteur non connecté ne met pas en séquestre',
  (SELECT CASE WHEN has_function_privilege('anon', 'public.fund_quest_escrow(uuid, text, numeric, uuid)', 'EXECUTE') THEN 'oui' ELSE 'non' END), 'non');
SELECT pg_temp.expect('l''aide de vérification des bénéficiaires reste interne',
  (SELECT CASE WHEN has_function_privilege('authenticated', 'public.quest_distribution_recipient_ok(uuid, uuid)', 'EXECUTE') THEN 'oui' ELSE 'non' END), 'non');

-- Le séquestre n'est plus un nombre que l'on écrit
SELECT pg_temp.expect('la responsable n''écrit pas le séquestre directement',
  pg_temp.ask(1, $q$UPDATE public.quests SET coins_escrow = 100000 WHERE id = 'f9600000-0000-4000-8000-0000000000a1' RETURNING 'écrit'$q$), '42501');
SELECT pg_temp.expect('ni son état',
  pg_temp.ask(1, $q$UPDATE public.quests SET ctg_escrow_status = 'released' WHERE id = 'f9600000-0000-4000-8000-0000000000a1' RETURNING 'écrit'$q$), '42501');
SELECT pg_temp.expect('une quête ne naît pas avec un séquestre',
  pg_temp.ask(1, $q$INSERT INTO public.quests (title, created_by_user_id, ctg_escrow) VALUES ('Avec séquestre', 'f9600000-0000-4000-8000-000000000001', 50) RETURNING 'écrit'$q$), '42501');
SELECT pg_temp.expect('une modification du reste de la quête passe',
  pg_temp.ask(1, $q$UPDATE public.quests SET title = 'Quête de test (distribution)' WHERE id = 'f9600000-0000-4000-8000-0000000000a1' RETURNING 'écrit'$q$), 'écrit');

-- Mise en séquestre depuis son propre portefeuille
SELECT pg_temp.expect('un membre de l''équipe ne met pas en séquestre', pg_temp.fund(6, 'coins', 10, 'f1'), '42501');
SELECT pg_temp.expect('pas plus que son solde', pg_temp.fund(1, 'coins', 5000, 'f1'), 'quest_escrow.balance_insufficient');
SELECT pg_temp.expect('pas de montant au millième', pg_temp.fund(1, 'coins', 1.001, 'f1'), 'quest_escrow.invalid_amount');
SELECT pg_temp.expect('300 Coins mis en séquestre', pg_temp.fund(1, 'coins', 300, 'f1'), 'false');
SELECT pg_temp.expect('la même demande ne débite pas deux fois', pg_temp.fund(1, 'coins', 300, 'f1'), 'true');
SELECT pg_temp.expect('200 $CTG mis en séquestre', pg_temp.fund(1, 'ctg', 200, 'f2'), 'false');
SELECT pg_temp.expect('le portefeuille de la responsable est débité une fois', pg_temp.coins(1) || ' Coins, ' || pg_temp.ctg(1) || ' CTG', '700 Coins, 300 / profil 300 CTG');
SELECT pg_temp.expect('le séquestre est rempli', pg_temp.escrow(), '300 Coins active / 200 CTG active');
SELECT pg_temp.expect('les débits sont inscrits',
  (SELECT string_agg(trim_scale(amount)::text, ',' ORDER BY amount) FROM (
     SELECT amount FROM public.coin_transactions WHERE user_id = pg_temp.user(1) AND type = 'QUEST_BUDGET_ALLOCATED'
     UNION ALL SELECT amount FROM public.ctg_transactions WHERE user_id = pg_temp.user(1) AND type = 'QUEST_BUDGET_ALLOCATED') t), '-300,-200');

-- Distribution : refus
SELECT pg_temp.expect('un membre de l''équipe ne distribue pas',
  pg_temp.dist(6, 'coins', '[{"user_id":"f9600000-0000-4000-8000-000000000006","coins":10}]', 'd1'), '42501');
SELECT pg_temp.expect('une inconnue ne distribue pas',
  pg_temp.dist(5, 'coins', '[{"user_id":"f9600000-0000-4000-8000-000000000005","coins":10}]', 'd1'), '42501');
SELECT pg_temp.expect('pas plus que le séquestre (lu en base)',
  pg_temp.dist(1, 'coins', '[{"user_id":"f9600000-0000-4000-8000-000000000002","coins":200},{"user_id":"f9600000-0000-4000-8000-000000000003","coins":100.01}]', 'd1'),
  'quest_escrow.escrow_insufficient');
SELECT pg_temp.expect('pas plus de $CTG que le séquestre',
  pg_temp.dist(1, 'ctg', '[{"user_id":"f9600000-0000-4000-8000-000000000002","ctg":201}]', 'd1'), 'quest_escrow.escrow_insufficient');
SELECT pg_temp.expect('pas une inconnue comme bénéficiaire',
  pg_temp.dist(1, 'coins', '[{"user_id":"f9600000-0000-4000-8000-000000000002","coins":10},{"user_id":"f9600000-0000-4000-8000-000000000005","coins":10}]', 'd1'), '42501');
SELECT pg_temp.expect('pas une personne qui ne fait que suivre',
  pg_temp.dist(1, 'coins', '[{"user_id":"f9600000-0000-4000-8000-000000000004","coins":10}]', 'd1'), '42501');
SELECT pg_temp.expect('pas de montant négatif',
  pg_temp.dist(1, 'coins', '[{"user_id":"f9600000-0000-4000-8000-000000000002","coins":-10}]', 'd1'), 'quest_escrow.invalid_amount');
SELECT pg_temp.expect('pas de $CTG dans une distribution en Coins',
  pg_temp.dist(1, 'coins', '[{"user_id":"f9600000-0000-4000-8000-000000000002","coins":10,"ctg":5}]', 'd1'), 'quest_escrow.invalid_amount');
SELECT pg_temp.expect('pas deux fois la même personne',
  pg_temp.dist(1, 'coins', '[{"user_id":"f9600000-0000-4000-8000-000000000002","coins":10},{"user_id":"f9600000-0000-4000-8000-000000000002","coins":10}]', 'd1'),
  'quest_escrow.duplicate_recipient');
SELECT pg_temp.expect('après les refus, rien n''a bougé',
  pg_temp.escrow() || ' | ' || pg_temp.coins(2) || ' | ' || (SELECT count(*)::text FROM public.quest_distributions WHERE quest_id = 'f9600000-0000-4000-8000-0000000000a1'),
  '300 Coins active / 200 CTG active | 0 | 0');

-- Distribution valide, dans les deux monnaies
SELECT pg_temp.expect('la responsable distribue',
  pg_temp.dist(1, 'both', '[{"user_id":"f9600000-0000-4000-8000-000000000002","coins":100,"ctg":50},{"user_id":"f9600000-0000-4000-8000-000000000003","coins":50.5,"ctg":25},{"user_id":"f9600000-0000-4000-8000-000000000006","coins":0}]', 'd1'),
  'false');
SELECT pg_temp.expect('le double clic ne crédite pas deux fois',
  pg_temp.dist(1, 'both', '[{"user_id":"f9600000-0000-4000-8000-000000000002","coins":100,"ctg":50},{"user_id":"f9600000-0000-4000-8000-000000000003","coins":50.5,"ctg":25}]', 'd1'),
  'true');
SELECT pg_temp.expect('les bénéficiaires sont crédités, une fois',
  pg_temp.coins(2) || ' Coins, ' || pg_temp.ctg(2) || ' CTG | ' || pg_temp.coins(3) || ' Coins, ' || pg_temp.ctg(3) || ' CTG',
  '100 Coins, 50 / profil 50 CTG | 50.5 Coins, 25 / profil 25 CTG');
SELECT pg_temp.expect('le séquestre a perdu exactement ce qui a été crédité', pg_temp.escrow(), '149.5 Coins active / 125 CTG active');
SELECT pg_temp.expect('une seule distribution, dans les deux monnaies, sans la ligne à zéro',
  (SELECT count(*)::text || ' ' || min(currency) || ' ' || min(jsonb_array_length(recipient_snapshot->'recipients'))::text || ' ' || min(trim_scale(total_amount))::text
   FROM public.quest_distributions WHERE quest_id = 'f9600000-0000-4000-8000-0000000000a1'), '1 both 2 225.5');
SELECT pg_temp.expect('les transactions portent la distribution',
  (SELECT count(*)::text FROM public.quest_distributions d
   JOIN public.coin_transactions c ON c.source = 'quest_distribution:' || d.id
   JOIN public.ctg_transactions t ON t.reward_key = 'quest_distribution:' || d.id AND t.user_id = c.user_id
   WHERE d.quest_id = 'f9600000-0000-4000-8000-0000000000a1'), '2');
SELECT pg_temp.expect('le journal d''activité garde la trace',
  (SELECT metadata->>'total_coins' || ' / ' || (metadata->>'total_ctg') FROM public.activity_log
   WHERE action_type = 'quest_distribution' AND target_id = 'f9600000-0000-4000-8000-0000000000a1'), '150.5 / 75');
SELECT pg_temp.expect('chaque bénéficiaire est prévenu de ce qu''il a reçu',
  pg_temp.ask(1, $q$SELECT x->>'inserted' FROM public.notify_quest_distribution(
    (SELECT id FROM public.quest_distributions WHERE quest_id = 'f9600000-0000-4000-8000-0000000000a1')) AS x$q$), '2');
SELECT pg_temp.expect('le montant annoncé est celui qui est crédité',
  (SELECT body FROM public.notifications WHERE user_id = pg_temp.user(3) AND type = 'quest_distribution'),
  '50.5 Coins + 25 $CTG reçus de la quête « Quête de test (distribution) »');

-- Vider le séquestre en Coins
SELECT pg_temp.expect('le reste des Coins est distribué',
  pg_temp.dist(1, 'coins', '[{"user_id":"f9600000-0000-4000-8000-000000000002","coins":149.5}]', 'd2'), 'false');
SELECT pg_temp.expect('le séquestre en Coins est libéré', pg_temp.escrow(), '0 Coins released / 125 CTG active');
SELECT pg_temp.expect('plus rien à distribuer',
  pg_temp.dist(1, 'coins', '[{"user_id":"f9600000-0000-4000-8000-000000000002","coins":1}]', 'd3'), 'quest_escrow.escrow_insufficient');
SELECT pg_temp.expect('total : rien de créé ni de perdu',
  (SELECT trim_scale(sum(coins_balance))::text FROM public.profiles WHERE user_id IN (pg_temp.user(1), pg_temp.user(2), pg_temp.user(3)))
  || ' + ' || (SELECT trim_scale(coins_escrow)::text FROM public.quests WHERE id = 'f9600000-0000-4000-8000-0000000000a1'), '1000 + 0');

SELECT pg_temp.expect('les distributions de la nouvelle fonction ne sont pas prises pour des pertes',
  (SELECT x::text FROM public.restore_quest_coins_escrow() AS x) || ' | ' || pg_temp.escrow(),
  '{"quests": 0, "coins_restored": 0} | 0 Coins released / 125 CTG active');

-- Les écritures directes restent refusées
SELECT pg_temp.expect('pas de transaction en Coins au nom d''autrui',
  pg_temp.ask(1, $q$INSERT INTO public.coin_transactions (user_id, amount, type, quest_id) VALUES ('f9600000-0000-4000-8000-000000000002', 10, 'QUEST_DISTRIBUTION', 'f9600000-0000-4000-8000-0000000000a1') RETURNING 'écrit'$q$), '42501');
SELECT pg_temp.expect('pas de transaction en $CTG au nom d''autrui',
  pg_temp.ask(1, $q$INSERT INTO public.ctg_transactions (user_id, amount, balance_after, type) VALUES ('f9600000-0000-4000-8000-000000000002', 10, 10, 'QUEST_DISTRIBUTION') RETURNING 'écrit'$q$), '42501');
SELECT pg_temp.expect('pas de solde d''autrui écrit',
  pg_temp.ask(1, $q$WITH u AS (UPDATE public.profiles SET coins_balance = 99999 WHERE user_id = 'f9600000-0000-4000-8000-000000000002' RETURNING 1) SELECT count(*)::text FROM u$q$), '0');
SELECT pg_temp.expect('pas de distribution écrite à la main',
  pg_temp.ask(1, $q$INSERT INTO public.quest_distributions (quest_id, currency, distribution_mode, total_amount, recipient_snapshot) VALUES ('f9600000-0000-4000-8000-0000000000a1', 'coins', 'manual', 1, '{}') RETURNING 'écrit'$q$), '42501');
SELECT pg_temp.expect('le solde de la contributrice n''a pas bougé', pg_temp.coins(2), '249.5');
SELECT pg_temp.expect('après les distributions, le séquestre reste fermé aux écritures directes',
  pg_temp.ask(1, $q$UPDATE public.quests SET ctg_escrow = 100000 WHERE id = 'f9600000-0000-4000-8000-0000000000a1' RETURNING 'écrit'$q$), '42501');

SELECT 'Tous les contrôles de la distribution sont passés' AS resultat;
ROLLBACK;
