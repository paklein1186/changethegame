-- Notifications d'économie et de contrats des quêtes (20270113170000_notify_economy.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/notify_economy_rls.sql
-- À lancer sur une base locale ou de préproduction. Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
-- 1 responsable (créatrice de la quête) · 2 contributrice · 3 autre participant · 4 inconnu
INSERT INTO auth.users (id, email, aud, role)
SELECT ('f9500000-0000-4000-8000-00000000000' || n)::uuid, 'e' || n || '@economie.test', 'authenticated', 'authenticated' FROM generate_series(1, 4) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@economie.test' ON CONFLICT DO NOTHING;
INSERT INTO public.quests (id, title, created_by_user_id)
VALUES ('f9500000-0000-4000-8000-0000000000a1', 'Quête de test (économie)', 'f9500000-0000-4000-8000-000000000001');
INSERT INTO public.quest_participants (quest_id, user_id)
VALUES ('f9500000-0000-4000-8000-0000000000a1', 'f9500000-0000-4000-8000-000000000002'),
  ('f9500000-0000-4000-8000-0000000000a1', 'f9500000-0000-4000-8000-000000000003');

CREATE FUNCTION pg_temp.ask(n int, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', format('{"sub":"f9500000-0000-4000-8000-00000000000%s","role":"authenticated"}', n), true);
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
-- La personne n appelle public.<fonction>(<ligne>) ; rend le nombre de notifications écrites.
CREATE FUNCTION pg_temp.call(n int, p_fn text, p_row text) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.ask(n, format('SELECT x->>''inserted'' FROM public.%I(%L::uuid) AS x', p_fn, 'f9500000-0000-4000-8000-0000000000' || p_row))
$$;
CREATE FUNCTION pg_temp.user(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('f9500000-0000-4000-8000-00000000000' || n)::uuid $$;
CREATE FUNCTION pg_temp.body(r int, p_type text) RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(title || ' | ' || body, ' / ') FROM public.notifications WHERE user_id = pg_temp.user(r) AND type = p_type AND sender_user_id IS NOT NULL
$$;

-- Droits
SELECT pg_temp.expect('un visiteur non connecté n''appelle pas notify_quest_distribution',
  (SELECT CASE WHEN has_function_privilege('anon', 'public.notify_quest_distribution(uuid)', 'EXECUTE') THEN 'oui' ELSE 'non' END), 'non');

-- Contribution : un responsable, au nom d'une autre personne, récente
INSERT INTO public.contribution_logs (id, title, user_id, quest_id, weighted_units)
VALUES ('f9500000-0000-4000-8000-0000000000b1', 'Contribution de test', 'f9500000-0000-4000-8000-000000000002', 'f9500000-0000-4000-8000-0000000000a1', 1.5);
SELECT pg_temp.expect('un simple participant n''annonce pas la contribution d''un autre', pg_temp.call(3, 'notify_contribution_logged', 'b1'), '42501');
SELECT pg_temp.expect('le responsable l''annonce', pg_temp.call(1, 'notify_contribution_logged', 'b1'), '1');
SELECT pg_temp.expect('avec les unités enregistrées', pg_temp.body(2, 'CONTRIBUTION_LOGGED'),
  'Contribution enregistrée | 1.5 WU pour « Quête de test (économie) » dans Quête de test (économie)');
SELECT pg_temp.expect('une contribution ne s''annonce qu''une fois', pg_temp.call(1, 'notify_contribution_logged', 'b1'), '0');

-- Financement : le financement payé de l'appelant ET sa dépense de crédits
INSERT INTO public.quest_funding (id, quest_id, funder_user_id, type, amount, status)
VALUES ('f9500000-0000-4000-8000-0000000000c1', 'f9500000-0000-4000-8000-0000000000a1', 'f9500000-0000-4000-8000-000000000004', 'CREDITS', 20, 'PAID');
SELECT pg_temp.expect('un financement sans dépense de crédits n''est pas annoncé', pg_temp.call(4, 'notify_quest_funded', 'c1'), '42501');
INSERT INTO public.credit_transactions (user_id, type, amount, source, related_entity_type, related_entity_id)
VALUES ('f9500000-0000-4000-8000-000000000004', 'SPENT_FEATURE', -20, 'QUEST_FUNDING', 'Quest', 'f9500000-0000-4000-8000-0000000000a1');
SELECT pg_temp.expect('personne d''autre n''annonce ce financement', pg_temp.call(3, 'notify_quest_funded', 'c1'), '42501');
SELECT pg_temp.expect('le financeur prévient la créatrice', pg_temp.call(4, 'notify_quest_funded', 'c1'), '1');
SELECT pg_temp.expect('avec le montant enregistré', pg_temp.body(1, 'QUEST_FUNDED_CREDITS'),
  'Quête financée ! | e4 a ajouté 20 $CTG à votre quête « Quête de test (économie) »');

-- Distribution : seulement ce qui est réellement inscrit au nom de chacun
INSERT INTO public.quest_distributions (id, quest_id, currency, distribution_mode, total_amount, distributed_by, recipient_snapshot)
VALUES ('f9500000-0000-4000-8000-0000000000d1', 'f9500000-0000-4000-8000-0000000000a1', 'coins', 'equal', 13, 'f9500000-0000-4000-8000-000000000001',
  '{"recipients":[{"user_id":"f9500000-0000-4000-8000-000000000002","amount_coins":10},{"user_id":"f9500000-0000-4000-8000-000000000003","amount_coins":999999}]}');
INSERT INTO public.coin_transactions (user_id, amount, type, quest_id, source)
VALUES ('f9500000-0000-4000-8000-000000000002', 10, 'QUEST_DISTRIBUTION', 'f9500000-0000-4000-8000-0000000000a1', 'quest_distribution:f9500000-0000-4000-8000-0000000000d1');
INSERT INTO public.ctg_transactions (user_id, amount, balance_after, type, related_entity_id)
VALUES ('f9500000-0000-4000-8000-000000000002', 3, 3, 'QUEST_DISTRIBUTION', 'f9500000-0000-4000-8000-0000000000a1');
SELECT pg_temp.expect('un participant n''annonce pas la distribution d''un autre', pg_temp.call(3, 'notify_quest_distribution', 'd1'), '42501');
SELECT pg_temp.expect('la responsable annonce : un seul bénéficiaire crédité', pg_temp.call(1, 'notify_quest_distribution', 'd1'), '1');
SELECT pg_temp.expect('le montant vient des transactions, pas du tableau', pg_temp.body(2, 'quest_distribution'),
  'Vous avez reçu une distribution | 10 Coins + 3 $CTG reçus de la quête « Quête de test (économie) »');
SELECT pg_temp.expect('rien pour qui n''a rien reçu, quoi qu''en dise le tableau', coalesce(pg_temp.body(3, 'quest_distribution'), ''), '');
-- Tout responsable peut annoncer (décision de PA du 2026-12-11), mais une seule fois par bénéficiaire.
INSERT INTO public.quest_participants (quest_id, user_id, role, access_level)
VALUES ('f9500000-0000-4000-8000-0000000000a1', 'f9500000-0000-4000-8000-000000000004', 'ADMIN', 'lead');
SELECT pg_temp.expect('un autre responsable peut l''annoncer, sans doublon', pg_temp.call(4, 'notify_quest_distribution', 'd1'), '0');
SELECT pg_temp.expect('la bénéficiaire n''a qu''une annonce',
  (SELECT count(*)::text FROM public.notifications WHERE user_id = pg_temp.user(2) AND type = 'quest_distribution' AND sender_user_id IS NOT NULL), '1');
DELETE FROM public.quest_participants WHERE quest_id = 'f9500000-0000-4000-8000-0000000000a1' AND user_id = 'f9500000-0000-4000-8000-000000000004';

-- Sortie : pour soi-même, ou pour un autre si l'on est responsable
INSERT INTO public.contributor_exits (exit_type, leaver_class, id, quest_id, user_id, exit_initiated_by)
VALUES ('voluntary', 'good', 'f9500000-0000-4000-8000-0000000000e1', 'f9500000-0000-4000-8000-0000000000a1', 'f9500000-0000-4000-8000-000000000002', 'f9500000-0000-4000-8000-000000000003');
SELECT pg_temp.expect('un participant n''annonce pas la sortie d''un autre', pg_temp.call(3, 'notify_contributor_exit', 'e1'), '42501');
INSERT INTO public.contributor_exits (exit_type, leaver_class, id, quest_id, user_id, exit_initiated_by, settlement_amount, settlement_pct)
VALUES ('voluntary', 'good', 'f9500000-0000-4000-8000-0000000000e2', 'f9500000-0000-4000-8000-0000000000a1', 'f9500000-0000-4000-8000-000000000002', 'f9500000-0000-4000-8000-000000000001', 40, 50);
SELECT pg_temp.expect('la responsable annonce la sortie qu''elle a ouverte', pg_temp.call(1, 'notify_contributor_exit', 'e2'), '1');
SELECT pg_temp.expect('avec le règlement enregistré', pg_temp.body(2, 'ocu_exit'),
  'Sortie de la quête « Quête de test (économie) » | Votre sortie est enregistrée. Règlement : 40 Coins (50 % de la valeur).');

-- Contrat : un responsable, contrat en attente, ses signataires
INSERT INTO public.quest_contracts (id, quest_id, title, status, created_by)
VALUES ('f9500000-0000-4000-8000-0000000000f1', 'f9500000-0000-4000-8000-0000000000a1', 'Contrat de test', 'draft', 'f9500000-0000-4000-8000-000000000001');
INSERT INTO public.contract_signatories (contract_id, user_id)
VALUES ('f9500000-0000-4000-8000-0000000000f1', 'f9500000-0000-4000-8000-000000000002'),
  ('f9500000-0000-4000-8000-0000000000f1', 'f9500000-0000-4000-8000-000000000003');
SELECT pg_temp.expect('pas de demande de signature sur un brouillon', pg_temp.call(1, 'notify_contract_signatories', 'f1'), 'Contract is not awaiting signatures');
UPDATE public.quest_contracts SET status = 'pending_signatures' WHERE id = 'f9500000-0000-4000-8000-0000000000f1';
SELECT pg_temp.expect('un signataire n''envoie pas les demandes', pg_temp.call(2, 'notify_contract_signatories', 'f1'), '42501');
SELECT pg_temp.expect('la responsable prévient les deux signataires', pg_temp.call(1, 'notify_contract_signatories', 'f1'), '2');
SELECT pg_temp.expect('une seule demande par contrat', pg_temp.call(1, 'notify_contract_signatories', 'f1'), '0');
SELECT pg_temp.expect('pas de refus à annoncer sans refus', pg_temp.call(2, 'notify_contract_declined', 'f1'), '42501');
UPDATE public.contract_signatories SET rejected_at = now()
WHERE contract_id = 'f9500000-0000-4000-8000-0000000000f1' AND user_id = 'f9500000-0000-4000-8000-000000000002';
SELECT pg_temp.expect('le signataire qui refuse prévient la créatrice', pg_temp.call(2, 'notify_contract_declined', 'f1'), '1');
SELECT pg_temp.expect('avec son nom', pg_temp.body(1, 'contract_declined'),
  'Signature de contrat refusée | e2 a refusé de signer le contrat de « Quête de test (économie) »');

-- Avenant : celui que l'appelant vient de proposer, aux autres signataires
INSERT INTO public.contract_amendments (id, contract_id, amendment_number, proposed_by, status)
VALUES ('f9500000-0000-4000-8000-0000000000f2', 'f9500000-0000-4000-8000-0000000000f1', 2, 'f9500000-0000-4000-8000-000000000003', 'proposed');
SELECT pg_temp.expect('personne d''autre n''annonce cet avenant', pg_temp.call(1, 'notify_amendment_proposed', 'f2'), '42501');
SELECT pg_temp.expect('son auteur prévient l''autre signataire', pg_temp.call(3, 'notify_amendment_proposed', 'f2'), '1');
SELECT pg_temp.expect('avec le numéro enregistré', pg_temp.body(2, 'amendment_proposed'),
  'Avenant n° 2 proposé | Un nouvel avenant est proposé au contrat de « Quête de test (économie) »');

-- La barrière générique ne laisse plus passer ces types ni le lien par contribution
SELECT pg_temp.expect('send_notifications refuse les distributions',
  pg_temp.ask(1, $q$SELECT (x->>'inserted') FROM public.send_notifications('[{"user_id":"f9500000-0000-4000-8000-000000000002","type":"quest_distribution","title":"Faux"}]'::jsonb) AS x$q$),
  'Notification type quest_distribution cannot be sent from the app');
SELECT pg_temp.expect('send_notifications refuse les jalons, même à soi-même',
  pg_temp.ask(1, $q$SELECT (x->>'inserted') FROM public.send_notifications('[{"user_id":"f9500000-0000-4000-8000-000000000001","type":"milestone_completed","title":"Faux"}]'::jsonb) AS x$q$),
  'Notification type milestone_completed cannot be sent from the app');

SELECT 'Tous les contrôles des notifications d''économie sont passés' AS resultat;
ROLLBACK;
