-- XP et crédits : seulement côté serveur (20270119130000_xp_credit_grants_caller.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/xp_credit_grants_rls.sql
-- À lancer sur une base locale ou de préproduction à jour des migrations. Transaction annulée à la fin : rien n'est
-- écrit. S'arrête sur « ÉCHEC … ». Deux appels directs refusés affichent une ERREUR attendue (signalée juste avant).
-- Les variables psql (\gset) relisent une réponse entière de claim_xp_reward.
BEGIN;
-- 1 responsable de la quête · 2 contributrice, porteuse de la tâche, autrice des attestations · 3 personne extérieure
-- · 4 second contributeur (entré après la personne 2 : payé après elle quand le séquestre ne couvre pas tout)
INSERT INTO auth.users (id, email, aud, role)
SELECT ('f9c10000-0000-4000-8000-00000000000' || n)::uuid, 'x' || n || '@xp-credits.test', 'authenticated', 'authenticated'
FROM generate_series(1, 4) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@xp-credits.test' ON CONFLICT DO NOTHING;
UPDATE public.profiles SET credits_balance = 10, xp = 0, xp_pending = 0 WHERE user_id IN (
  'f9c10000-0000-4000-8000-000000000001', 'f9c10000-0000-4000-8000-000000000002', 'f9c10000-0000-4000-8000-000000000003',
  'f9c10000-0000-4000-8000-000000000004');

-- Séquestre de 12 crédits (écrit ici par le propriétaire de la base, comme le ferait une fonction) : de quoi payer la
-- tâche (4) et une seule part de clôture (6), pas deux.
INSERT INTO public.quests (id, title, created_by_user_id, owner_type, owner_id, is_draft, credit_reward, escrow_credits) VALUES
  ('f9c10000-0000-4000-8000-0000000000a1', 'Quête de test (gains)', 'f9c10000-0000-4000-8000-000000000001',
   'USER', 'f9c10000-0000-4000-8000-000000000001', false, 6, 12);
SELECT set_config('request.jwt.claims', '{"sub":"f9c10000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT public.set_quest_register_entry('f9c10000-0000-4000-8000-0000000000a1', 'f9c10000-0000-4000-8000-000000000002', 'contributeur');
SELECT public.set_quest_register_entry('f9c10000-0000-4000-8000-0000000000a1', 'f9c10000-0000-4000-8000-000000000004', 'contributeur');
SELECT set_config('request.jwt.claims', '', true);
-- Même transaction, même horodatage : l'ordre de paiement retombe sur l'identifiant (2 avant 4). On l'impose quand même.
UPDATE public.quest_participants SET created_at = created_at + interval '1 second'
WHERE quest_id = 'f9c10000-0000-4000-8000-0000000000a1' AND user_id = 'f9c10000-0000-4000-8000-000000000004';
INSERT INTO public.quest_subtasks (id, quest_id, title, status, credit_reward, assignee_user_id, assignee_user_ids) VALUES
  ('f9c10000-0000-4000-8000-0000000000b1', 'f9c10000-0000-4000-8000-0000000000a1', 'Tâche payée', 'TODO', 4,
   'f9c10000-0000-4000-8000-000000000002', ARRAY['f9c10000-0000-4000-8000-000000000002']);

-- Attestations de la personne 2 (privées : pas d'XP de confiance à côté) : l'une confirmée il y a 13 mois, l'autre il y a 1 mois.
INSERT INTO public.trust_edges (id, from_node_type, from_node_id, to_node_type, to_node_id, edge_type, visibility, created_by,
                                created_at, last_confirmed_at) VALUES
  ('f9c10000-0000-4000-8000-0000000000e1', 'profile', 'f9c10000-0000-4000-8000-000000000002', 'profile',
   'f9c10000-0000-4000-8000-000000000001', 'skill_trust', 'private', 'f9c10000-0000-4000-8000-000000000002',
   now() - interval '13 months', now() - interval '13 months'),
  ('f9c10000-0000-4000-8000-0000000000e2', 'profile', 'f9c10000-0000-4000-8000-000000000002', 'profile',
   'f9c10000-0000-4000-8000-000000000001', 'collaboration', 'private', 'f9c10000-0000-4000-8000-000000000002',
   now() - interval '1 month', now() - interval '1 month');

CREATE FUNCTION pg_temp.ask(n int, q text, p_role text DEFAULT 'authenticated') RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  IF p_role = 'authenticated' THEN
    PERFORM set_config('request.jwt.claims', format('{"sub":"f9c10000-0000-4000-8000-00000000000%s","role":"authenticated"}', n), true);
    SET LOCAL ROLE authenticated;
  ELSE
    PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
    SET LOCAL ROLE anon;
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
CREATE FUNCTION pg_temp.can(p_role text, p_name text) RETURNS text LANGUAGE sql AS $$
  SELECT CASE WHEN bool_or(has_function_privilege(p_role, p.oid, 'EXECUTE')) THEN 'oui' ELSE 'non' END
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = p_name
$$;
-- Ce qui a été versé se lit dans les journaux (credit_transactions, xp_events) : protect_profile_sensitive_fields
-- remet les totaux du profil quand la personne connectée est aussi la bénéficiaire, même dans une fonction de la base.
CREATE FUNCTION pg_temp.credits(n int) RETURNS text LANGUAGE sql AS $$
  SELECT coalesce(sum(amount), 0)::text FROM public.credit_transactions WHERE user_id = ('f9c10000-0000-4000-8000-00000000000' || n)::uuid
$$;
CREATE FUNCTION pg_temp.xp(n int) RETURNS text LANGUAGE sql AS $$
  SELECT coalesce(sum(amount), 0)::text FROM public.xp_events WHERE user_id = ('f9c10000-0000-4000-8000-00000000000' || n)::uuid
$$;
CREATE FUNCTION pg_temp.balance(n int) RETURNS text LANGUAGE sql AS $$
  SELECT credits_balance::text FROM public.profiles WHERE user_id = ('f9c10000-0000-4000-8000-00000000000' || n)::uuid
$$;
CREATE FUNCTION pg_temp.escrow(q uuid DEFAULT 'f9c10000-0000-4000-8000-0000000000a1') RETURNS text LANGUAGE sql AS $$
  SELECT escrow_credits::text FROM public.quests WHERE id = q
$$;

-- ---------------------------------------------------------------------------
-- 1. Droits d'exécution
-- ---------------------------------------------------------------------------
SELECT pg_temp.expect(f || ' : visiteur', pg_temp.can('anon', f), 'non'),
       pg_temp.expect(f || ' : compte connecté', pg_temp.can('authenticated', f), 'non'),
       pg_temp.expect(f || ' : serveur', pg_temp.can('service_role', f), 'oui')
FROM unnest(ARRAY['grant_user_xp', 'grant_user_credits', 'pay_xp_reward']) f;
SELECT pg_temp.expect('claim_xp_reward : visiteur', pg_temp.can('anon', 'claim_xp_reward'), 'non'),
       pg_temp.expect('claim_xp_reward : compte connecté', pg_temp.can('authenticated', 'claim_xp_reward'), 'oui');

SELECT pg_temp.expect('un visiteur ne se crédite pas',
  pg_temp.ask(0, $q$SELECT public.grant_user_credits('f9c10000-0000-4000-8000-000000000003', 1000, 'PURCHASE')::text$q$, 'anon'), '42501');
SELECT pg_temp.expect('un compte ne se crédite pas lui-même',
  pg_temp.ask(3, $q$SELECT public.grant_user_credits('f9c10000-0000-4000-8000-000000000003', 1000, 'ADMIN_GRANT')::text$q$), '42501');
SELECT pg_temp.expect('un compte ne donne pas d''XP',
  pg_temp.ask(3, $q$SELECT public.grant_user_xp('f9c10000-0000-4000-8000-000000000003', 'QUEST_CREATED', 9999)::text$q$), '42501');
SELECT pg_temp.expect('un visiteur ne demande pas de gain',
  pg_temp.ask(0, $q$SELECT public.claim_xp_reward('quest_created', 'f9c10000-0000-4000-8000-0000000000a1')::text$q$, 'anon'), '42501');
SELECT pg_temp.expect('aucun crédit pour la personne 3', pg_temp.credits(3), '0');

-- ---------------------------------------------------------------------------
-- 2. Garde interne, même si un EXECUTE était rouvert : appel direct avec un compte, puis sans personne connectée
--    (appels au premier niveau, hors de toute fonction, pour que le garde voie un appel direct)
-- ---------------------------------------------------------------------------
\set ON_ERROR_STOP 0
\set ON_ERROR_ROLLBACK on
SELECT 'Deux ERREURS attendues : « L''XP ne s''accorde que côté serveur » et « Les crédits ne s''accordent que côté serveur »' AS note;
SELECT set_config('request.jwt.claims', '{"sub":"f9c10000-0000-4000-8000-000000000003","role":"authenticated"}', true);
SELECT public.grant_user_xp('f9c10000-0000-4000-8000-000000000003', 'QUEST_CREATED', 9999);
SELECT set_config('request.jwt.claims', '', true);
SELECT public.grant_user_credits('f9c10000-0000-4000-8000-000000000003', 1000, 'PURCHASE');
\set ON_ERROR_ROLLBACK off
\set ON_ERROR_STOP 1
SELECT pg_temp.expect('appel direct refusé : pas d''XP', pg_temp.xp(3), '0');
SELECT pg_temp.expect('appel sans personne connectée refusé : pas de crédits', pg_temp.credits(3), '0');
SELECT pg_temp.expect('solde de la personne 3 intact', pg_temp.balance(3), '10');

-- Le serveur (clé de service) accorde toujours, et libère enfin l'XP de confiance en attente.
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);
SELECT public.grant_user_xp('f9c10000-0000-4000-8000-000000000003', 'ADJUSTMENT', 7);
UPDATE public.profiles SET xp_pending = 10 WHERE user_id = 'f9c10000-0000-4000-8000-000000000003';
SELECT * FROM public.release_pending_trust_xp();
SELECT set_config('request.jwt.claims', '', true);
SELECT pg_temp.expect('le serveur accorde de l''XP, et libère 20 % de l''XP en attente', pg_temp.xp(3), '9');
SELECT pg_temp.expect('XP en attente diminuée',
  (SELECT xp_pending::text FROM public.profiles WHERE user_id = 'f9c10000-0000-4000-8000-000000000003'), '8');

-- ---------------------------------------------------------------------------
-- 3. Séquestre en crédits : pas d'écriture directe, vrai débit à la publication
-- ---------------------------------------------------------------------------
SELECT pg_temp.expect('le responsable n''écrit pas le séquestre', pg_temp.ask(1,
  $q$WITH u AS (UPDATE public.quests SET escrow_credits = 1000 WHERE id = 'f9c10000-0000-4000-8000-0000000000a1' RETURNING 1) SELECT count(*)::text FROM u$q$), '42501');
SELECT pg_temp.expect('séquestre inchangé', pg_temp.escrow(), '12');
SELECT pg_temp.expect('une quête créée depuis le navigateur naît sans séquestre', pg_temp.ask(3,
  $q$INSERT INTO public.quests (id, title, created_by_user_id, is_draft, funding_type, credit_budget, escrow_credits)
     VALUES ('f9c10000-0000-4000-8000-0000000000a3', 'Brouillon à budget', 'f9c10000-0000-4000-8000-000000000003', true, 'CREDITS', 4, 1000)
     RETURNING escrow_credits::text$q$), '0');
SELECT pg_temp.expect('publication : le budget passe au séquestre', pg_temp.ask(3,
  $q$UPDATE public.quests SET is_draft = false WHERE id = 'f9c10000-0000-4000-8000-0000000000a3' RETURNING escrow_credits::text$q$), '4');
SELECT pg_temp.expect('publication : le solde de la personne qui publie est vraiment débité', pg_temp.balance(3), '6');
SELECT pg_temp.expect('elle ne remonte pas son solde pour autant', pg_temp.ask(3,
  $q$WITH u AS (UPDATE public.profiles SET credits_balance = 500 WHERE user_id = 'f9c10000-0000-4000-8000-000000000003' RETURNING credits_balance) SELECT credits_balance::text FROM u$q$), '6');

-- ---------------------------------------------------------------------------
-- 4. claim_xp_reward : fait vérifié, montant de la base, une seule fois
-- ---------------------------------------------------------------------------
SELECT pg_temp.expect('genre inconnu',
  pg_temp.ask(1, $q$SELECT public.claim_xp_reward('jackpot', 'f9c10000-0000-4000-8000-0000000000a1')::text$q$), '22023');
SELECT pg_temp.expect('quête créée par quelqu''un d''autre',
  pg_temp.ask(3, $q$SELECT public.claim_xp_reward('quest_created', 'f9c10000-0000-4000-8000-0000000000a1')::text$q$), '42501');
SELECT pg_temp.expect('quête créée : 5 XP du barème',
  pg_temp.ask(1, $q$SELECT (public.claim_xp_reward('quest_created', 'f9c10000-0000-4000-8000-0000000000a1'))->>'xp'$q$), '5');
SELECT pg_temp.expect('quête créée : une seule fois',
  pg_temp.ask(1, $q$SELECT (public.claim_xp_reward('quest_created', 'f9c10000-0000-4000-8000-0000000000a1'))->>'xp'$q$), '0');
SELECT pg_temp.expect('vote sans vote', pg_temp.ask(3,
  $q$SELECT public.claim_xp_reward('governance_vote', 'f9c10000-0000-4000-8000-0000000000a1')::text$q$), '42501');

-- Tâche pas encore faite, puis faite
SELECT pg_temp.expect('tâche pas faite',
  pg_temp.ask(2, $q$SELECT public.claim_xp_reward('subtask_completed', 'f9c10000-0000-4000-8000-0000000000b1')::text$q$), '22023');
UPDATE public.quest_subtasks SET status = 'DONE' WHERE id = 'f9c10000-0000-4000-8000-0000000000b1';
SELECT pg_temp.expect('une personne extérieure ne fait pas valoir la tâche',
  pg_temp.ask(3, $q$SELECT public.claim_xp_reward('subtask_completed', 'f9c10000-0000-4000-8000-0000000000b1')::text$q$), '42501');
SELECT pg_temp.expect('la porteuse coche : 5 XP pour elle',
  pg_temp.ask(2, $q$SELECT (public.claim_xp_reward('subtask_completed', 'f9c10000-0000-4000-8000-0000000000b1'))->>'xp'$q$), '5');
SELECT pg_temp.expect('la porteuse ne se paie pas les crédits de la tâche', pg_temp.credits(2), '0');
SELECT pg_temp.expect('la porteuse : une seule fois',
  pg_temp.ask(2, $q$SELECT jsonb_array_length((public.claim_xp_reward('subtask_completed', 'f9c10000-0000-4000-8000-0000000000b1'))->'lines')::text$q$), '0');
SELECT pg_temp.expect('le responsable valide : les crédits de la tâche, sans seconde XP',
  pg_temp.ask(1, $q$SELECT (public.claim_xp_reward('subtask_completed', 'f9c10000-0000-4000-8000-0000000000b1'))->'lines'->0->>'credits'$q$), '4');
SELECT pg_temp.expect('crédits de la tâche versés une fois', pg_temp.credits(2), '4');
SELECT pg_temp.expect('solde de la porteuse crédité', pg_temp.balance(2), '14');
SELECT pg_temp.expect('les crédits de la tâche sortent du séquestre', pg_temp.escrow(), '8');
SELECT pg_temp.expect('le responsable : une seule fois',
  pg_temp.ask(1, $q$SELECT jsonb_array_length((public.claim_xp_reward('subtask_completed', 'f9c10000-0000-4000-8000-0000000000b1'))->'lines')::text$q$), '0');
SELECT pg_temp.expect('XP de la porteuse', pg_temp.xp(2), '5');

-- Clôture de la quête
SELECT pg_temp.expect('quête pas clôturée',
  pg_temp.ask(1, $q$SELECT public.claim_xp_reward('quest_completed', 'f9c10000-0000-4000-8000-0000000000a1')::text$q$), '22023');
UPDATE public.quests SET status = 'COMPLETED' WHERE id = 'f9c10000-0000-4000-8000-0000000000a1';
SELECT pg_temp.expect('une contributrice ne fait pas valoir la clôture',
  pg_temp.ask(2, $q$SELECT public.claim_xp_reward('quest_completed', 'f9c10000-0000-4000-8000-0000000000a1')::text$q$), '42501');
SELECT pg_temp.ask(1, $q$SELECT public.claim_xp_reward('quest_completed', 'f9c10000-0000-4000-8000-0000000000a1')::text$q$) AS closing \gset
SELECT pg_temp.expect('clôture par le responsable : 40 XP pour lui (créateur)', (:'closing'::jsonb)->>'xp', '40');
SELECT pg_temp.expect('participante : 30 XP de plus', pg_temp.xp(2), '35');
SELECT pg_temp.expect('second participant : 30 XP, même sans crédits', pg_temp.xp(4), '30');
SELECT pg_temp.expect('participante (entrée la première) : les crédits par participant', pg_temp.credits(2), '10');
SELECT pg_temp.expect('séquestre insuffisant : le second participant n''est pas payé', pg_temp.credits(4), '0');
SELECT pg_temp.expect('la réponse dit ce qui n''a pas été versé', (:'closing'::jsonb)->>'unpaid_credits', '6');
SELECT pg_temp.expect('et à qui', (:'closing'::jsonb)->'unpaid'->0->>'user_id', 'f9c10000-0000-4000-8000-000000000004');
SELECT pg_temp.expect('séquestre débité de la part versée seulement', pg_temp.escrow(), '2');
SELECT pg_temp.expect('la réponse donne le séquestre restant', (:'closing'::jsonb)->>'escrow_credits', '2');
SELECT pg_temp.expect('le responsable ne se paie pas de crédits', pg_temp.credits(1), '0');
SELECT pg_temp.ask(1, $q$SELECT public.claim_xp_reward('quest_completed', 'f9c10000-0000-4000-8000-0000000000a1')::text$q$) AS again \gset
SELECT pg_temp.expect('clôture : rien de versé deux fois', jsonb_array_length((:'again'::jsonb)->'lines')::text, '0');
SELECT pg_temp.expect('toujours dû au second participant', (:'again'::jsonb)->>'unpaid_credits', '6');
SELECT pg_temp.expect('rien de plus pour la participante', pg_temp.credits(2), '10');
-- Séquestre réapprovisionné (par le propriétaire de la base, comme une fonction) : le reste dû se verse, une fois.
UPDATE public.quests SET escrow_credits = escrow_credits + 10 WHERE id = 'f9c10000-0000-4000-8000-0000000000a1';
SELECT pg_temp.expect('séquestre réapprovisionné : le second participant est payé',
  pg_temp.ask(1, $q$SELECT (public.claim_xp_reward('quest_completed', 'f9c10000-0000-4000-8000-0000000000a1'))->'lines'->0->>'credits'$q$), '6');
SELECT pg_temp.expect('second participant crédité', pg_temp.credits(4), '6');
SELECT pg_temp.expect('séquestre : 12 - 6', pg_temp.escrow(), '6');
SELECT pg_temp.expect('clôture : une seule fois',
  pg_temp.ask(1, $q$SELECT jsonb_array_length((public.claim_xp_reward('quest_completed', 'f9c10000-0000-4000-8000-0000000000a1'))->'lines')::text$q$), '0');
SELECT pg_temp.expect('le registre des gains n''est pas écrit depuis le navigateur', pg_temp.ask(3,
  $q$INSERT INTO public.xp_reward_claims (claim_key, kind, entity_id, user_id, reward_type) VALUES ('x', 'x', gen_random_uuid(), 'f9c10000-0000-4000-8000-000000000003', 'x') RETURNING 'écrit'$q$), '42501');

-- ---------------------------------------------------------------------------
-- 5. decide_quest_proposal : séquestre, jamais sa propre proposition
-- ---------------------------------------------------------------------------
INSERT INTO public.quest_proposals (id, quest_id, proposer_type, proposer_id, title, requested_credits) VALUES
  ('f9c10000-0000-4000-8000-0000000000d1', 'f9c10000-0000-4000-8000-0000000000a1', 'USER', 'f9c10000-0000-4000-8000-000000000001', 'Ma propre aide', 0),
  ('f9c10000-0000-4000-8000-0000000000d2', 'f9c10000-0000-4000-8000-0000000000a1', 'USER', 'f9c10000-0000-4000-8000-000000000002', 'Aide trop chère', 50),
  ('f9c10000-0000-4000-8000-0000000000d3', 'f9c10000-0000-4000-8000-0000000000a1', 'USER', 'f9c10000-0000-4000-8000-000000000002', 'Aide couverte', 5);
SELECT pg_temp.expect('la personne qui a créé la quête n''accepte pas sa propre proposition', pg_temp.ask(1,
  $q$SELECT public.decide_quest_proposal('f9c10000-0000-4000-8000-0000000000d1', 'accept')::text$q$), '42501');
SELECT pg_temp.expect('elle reste en attente',
  (SELECT status FROM public.quest_proposals WHERE id = 'f9c10000-0000-4000-8000-0000000000d1'), 'PENDING');
SELECT pg_temp.expect('crédits demandés au-delà du séquestre : refus', pg_temp.ask(1,
  $q$SELECT public.decide_quest_proposal('f9c10000-0000-4000-8000-0000000000d2', 'accept')::text$q$), '22023');
SELECT pg_temp.expect('proposition refusée faute de séquestre : toujours en attente',
  (SELECT status FROM public.quest_proposals WHERE id = 'f9c10000-0000-4000-8000-0000000000d2'), 'PENDING');
SELECT pg_temp.expect('séquestre intact après le refus', pg_temp.escrow(), '6');
SELECT pg_temp.expect('crédits couverts : acceptée, séquestre débité',
  pg_temp.ask(1, $q$SELECT (public.decide_quest_proposal('f9c10000-0000-4000-8000-0000000000d3', 'accept'))->>'escrow_credits'$q$), '1');
SELECT pg_temp.expect('séquestre : 6 - 5', pg_temp.escrow(), '1');
SELECT pg_temp.expect('la personne aidante reçoit les 5 crédits', pg_temp.credits(2), '15');
-- Le serveur (site partenaire) garde la main : il a vérifié la personne qui agit de son côté.
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);
SELECT pg_temp.expect('le serveur accepte pour la personne qui agit, sans crédits demandés',
  (public.decide_quest_proposal('f9c10000-0000-4000-8000-0000000000d1', 'accept', 'f9c10000-0000-4000-8000-000000000001'))->>'status', 'ACCEPTED');
SELECT set_config('request.jwt.claims', '', true);

-- ---------------------------------------------------------------------------
-- 6. Renouvellement d'attestation : 12 mois, payé une fois, comptabilité hors de portée du créateur
-- ---------------------------------------------------------------------------
SELECT pg_temp.expect('attestation trop récente', pg_temp.ask(2,
  $q$SELECT public.process_trust_renewal('f9c10000-0000-4000-8000-0000000000e2', 'f9c10000-0000-4000-8000-000000000002')::text$q$), '22023');
SELECT pg_temp.expect('le créateur ne vieillit pas son attestation', pg_temp.ask(2,
  $q$WITH u AS (UPDATE public.trust_edges SET last_confirmed_at = now() - interval '2 years' WHERE id = 'f9c10000-0000-4000-8000-0000000000e2' RETURNING 1) SELECT count(*)::text FROM u$q$), '42501');
SELECT pg_temp.expect('renouvellement à 13 mois',
  pg_temp.ask(2, $q$SELECT (public.process_trust_renewal('f9c10000-0000-4000-8000-0000000000e1', 'f9c10000-0000-4000-8000-000000000002'))->>'success'$q$), 'true');
SELECT pg_temp.expect('+2 crédits', pg_temp.credits(2), '17');
SELECT pg_temp.expect('le créateur ne remet pas renewal_credit_granted à faux', pg_temp.ask(2,
  $q$WITH u AS (UPDATE public.trust_edges SET renewal_credit_granted = false WHERE id = 'f9c10000-0000-4000-8000-0000000000e1' RETURNING 1) SELECT count(*)::text FROM u$q$), '42501');
SELECT pg_temp.expect('aussitôt après : trop récent', pg_temp.ask(2,
  $q$SELECT public.process_trust_renewal('f9c10000-0000-4000-8000-0000000000e1', 'f9c10000-0000-4000-8000-000000000002')::text$q$), '22023');
-- Douze mois plus tard (simulé par la base), le renouvellement passe mais n'est plus payé.
UPDATE public.trust_edges SET last_confirmed_at = now() - interval '13 months' WHERE id = 'f9c10000-0000-4000-8000-0000000000e1';
SELECT pg_temp.expect('second renouvellement accepté',
  pg_temp.ask(2, $q$SELECT (public.process_trust_renewal('f9c10000-0000-4000-8000-0000000000e1', 'f9c10000-0000-4000-8000-000000000002'))->>'success'$q$), 'true');
SELECT pg_temp.expect('second renouvellement non payé', pg_temp.credits(2), '17');
-- Une attestation créée depuis le navigateur naît « confirmée maintenant », quelle que soit la date envoyée.
SELECT pg_temp.expect('date de confirmation imposée à la création', pg_temp.ask(2,
  $q$INSERT INTO public.trust_edges (from_node_type, from_node_id, to_node_type, to_node_id, edge_type, visibility, created_by, created_at, last_confirmed_at, renewal_credit_granted)
     VALUES ('profile', 'f9c10000-0000-4000-8000-000000000002', 'profile', 'f9c10000-0000-4000-8000-000000000003', 'reliability', 'private',
             'f9c10000-0000-4000-8000-000000000002', now() - interval '3 years', now() - interval '3 years', false)
     RETURNING (last_confirmed_at > now() - interval '1 minute' AND created_at > now() - interval '1 minute')::text$q$), 'true');

SELECT 'Tous les contrôles des gains d''XP et de crédits sont passés' AS resultat;
ROLLBACK;
