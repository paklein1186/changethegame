-- Vérification des retraits de Coins, des soldes et du grand livre (PR securite/retraits-coins,
-- migration 20270119140000_coins_withdrawal_guard.sql).
-- LECTURE SEULE : aucune requête n'écrit. À lancer dans l'éditeur SQL de Supabase (rôle postgres), avant la
-- migration pour l'état des lieux, puis après pour vérifier. Chaque requête est indépendante ; les colonnes
-- ajoutées par la migration (reserved_at, refunded_at, idempotency_key) sont lues par to_jsonb pour que le
-- script tourne aussi avant elle.

-- ─── 0. Taux de référence (cooperative_settings.coins_eur_rate) ──────────────────────────────────────────────
SELECT key, value, jsonb_typeof(value) AS type_json, updated_at
FROM public.cooperative_settings WHERE key = 'coins_eur_rate';

-- ─── 1. Demandes de retrait : euros demandés comparés aux Coins × taux ───────────────────────────────────────
WITH rate AS (
  SELECT CASE jsonb_typeof(value)
           WHEN 'number' THEN (value #>> '{}')::numeric
           WHEN 'string' THEN NULLIF(regexp_replace(value #>> '{}', '[^0-9.]', '', 'g'), '')::numeric
         END AS eur_per_coin
  FROM public.cooperative_settings WHERE key = 'coins_eur_rate'
)
SELECT r.id, r.user_id, r.status, r.created_at,
       r.amount_tokens, r.amount_fiat, r.currency,
       round(r.amount_tokens * rate.eur_per_coin, 2) AS euros_attendus_au_taux_actuel,
       r.amount_fiat - round(r.amount_tokens * rate.eur_per_coin, 2) AS ecart_euros,
       r.stripe_transfer_id, r.stripe_connect_account_id,
       r.reviewed_by_user_id, r.reviewed_at, r.processed_at, r.completed_at, r.admin_note,
       to_jsonb(r) ->> 'reserved_at' AS reserved_at,
       to_jsonb(r) ->> 'refunded_at' AS refunded_at,
       p.coins_balance AS solde_coins_actuel,
       p.stripe_account_id AS compte_stripe_du_profil,
       p.stripe_onboarding_complete, p.stripe_connect_onboarded
FROM public.coin_withdrawal_requests r
LEFT JOIN rate ON true
LEFT JOIN public.profiles p ON p.user_id = r.user_id
ORDER BY r.created_at DESC;

-- Résumé par statut ; les demandes versées (stripe_transfer_id) sont de l'argent réellement sorti.
SELECT status, count(*) AS demandes, sum(amount_tokens) AS coins, sum(amount_fiat) AS euros,
       count(*) FILTER (WHERE stripe_transfer_id IS NOT NULL) AS avec_virement_stripe,
       sum(amount_fiat) FILTER (WHERE stripe_transfer_id IS NOT NULL) AS euros_vires,
       count(*) FILTER (WHERE to_jsonb(r) ->> 'reserved_at' IS NULL) AS sans_reserve
FROM public.coin_withdrawal_requests r
GROUP BY status ORDER BY status;

-- ─── 2. Soldes de Coins que le grand livre ne justifie pas ───────────────────────────────────────────────────
-- Somme des mouvements de coin_transactions par personne comparée à profiles.coins_balance.
WITH ledger AS (
  SELECT user_id, sum(amount) AS somme_mouvements, count(*) AS mouvements
  FROM public.coin_transactions WHERE user_id IS NOT NULL GROUP BY user_id
)
SELECT p.user_id, p.name, p.coins_balance,
       coalesce(l.somme_mouvements, 0) AS somme_mouvements,
       p.coins_balance - coalesce(l.somme_mouvements, 0) AS ecart_non_justifie,
       coalesce(l.mouvements, 0) AS mouvements,
       (SELECT count(*) FROM public.coin_withdrawal_requests r WHERE r.user_id = p.user_id) AS demandes_de_retrait
FROM public.profiles p
LEFT JOIN ledger l ON l.user_id = p.user_id
WHERE p.coins_balance IS DISTINCT FROM coalesce(l.somme_mouvements, 0)
ORDER BY abs(p.coins_balance - coalesce(l.somme_mouvements, 0)) DESC
LIMIT 200;

-- Total des écarts (Coins sans justification au grand livre).
SELECT count(*) AS profils_en_ecart,
       sum(p.coins_balance - coalesce(l.s, 0)) FILTER (WHERE p.coins_balance > coalesce(l.s, 0)) AS coins_en_trop,
       sum(coalesce(l.s, 0) - p.coins_balance) FILTER (WHERE p.coins_balance < coalesce(l.s, 0)) AS coins_en_moins
FROM public.profiles p
LEFT JOIN (SELECT user_id, sum(amount) AS s FROM public.coin_transactions GROUP BY user_id) l ON l.user_id = p.user_id
WHERE p.coins_balance IS DISTINCT FROM coalesce(l.s, 0);

-- ─── 3. Lignes du grand livre sans origine plausible ─────────────────────────────────────────────────────────
-- Vue d'ensemble par type.
SELECT type, count(*) AS lignes, count(DISTINCT user_id) AS personnes,
       sum(amount) FILTER (WHERE amount > 0) AS credits, sum(amount) FILTER (WHERE amount < 0) AS debits,
       min(created_at) AS premiere, max(created_at) AS derniere
FROM public.coin_transactions GROUP BY type ORDER BY type;

-- Crédits (montant positif) qu'aucun chemin serveur n'explique. Origines plausibles :
--   fiat_deposit avec un montant en euros (stripe-webhook) ; earn d'un agent existant (process_agent_payment) ;
--   withdrawal_refund d'une demande existante. Tout le reste (QUEST_DISTRIBUTION, quest_payout… écrits depuis
--   le navigateur, ou types inconnus) est listé.
SELECT t.id, t.user_id, t.type, t.amount, t.source, t.fiat_backing_amount, t.related_entity_type, t.related_entity_id,
       t.quest_id, t.created_at, to_jsonb(t) ->> 'idempotency_key' AS idempotency_key,
       CASE
         WHEN t.type = 'fiat_deposit' THEN 'achat sans montant en euros'
         WHEN t.type = 'earn' THEN 'gain d''agent sans agent'
         WHEN t.type = 'withdrawal_refund' THEN 'remboursement sans demande'
         ELSE 'crédit écrit hors chemin serveur connu'
       END AS motif
FROM public.coin_transactions t
WHERE t.amount > 0
  AND NOT (t.type = 'fiat_deposit' AND coalesce(t.fiat_backing_amount, 0) > 0)
  AND NOT (t.type = 'earn' AND t.related_entity_type = 'agent'
           AND EXISTS (SELECT 1 FROM public.agents a WHERE a.id = t.related_entity_id))
  AND NOT (t.type = 'withdrawal_refund'
           AND EXISTS (SELECT 1 FROM public.coin_withdrawal_requests r WHERE r.id = t.related_entity_id))
ORDER BY t.amount DESC, t.created_at DESC
LIMIT 500;

-- Achats de Coins crédités deux fois (même source et même personne à moins d'une heure d'intervalle :
-- relivraison Stripe avant l'idempotence).
SELECT a.user_id, a.source, a.amount, a.created_at AS premier, b.created_at AS second, b.id AS ligne_en_double
FROM public.coin_transactions a
JOIN public.coin_transactions b
  ON b.user_id = a.user_id AND b.type = a.type AND b.source = a.source AND b.amount = a.amount
 AND b.created_at > a.created_at AND b.created_at < a.created_at + interval '1 hour'
WHERE a.type = 'fiat_deposit'
ORDER BY a.created_at DESC;

-- Gains d'agents payés en crédits : des crédits gratuits peuvent devenir des Coins retirables.
SELECT t.user_id AS createur, count(*) AS paiements, sum(t.amount) AS coins_gagnes,
       sum(at.credits_used) AS credits_payes_par_les_usagers,
       count(*) FILTER (WHERE at.user_id = t.user_id) AS paiements_a_soi_meme
FROM public.coin_transactions t
JOIN public.agent_transactions at
  ON at.agent_id = t.related_entity_id AND abs(extract(epoch FROM at.created_at - t.created_at)) < 5
WHERE t.type = 'earn' AND t.related_entity_type = 'agent'
GROUP BY t.user_id ORDER BY coins_gagnes DESC
LIMIT 100;

-- ─── 4. Règles d'accès et droits actuels ─────────────────────────────────────────────────────────────────────
SELECT tablename, policyname, cmd, roles, permissive, qual, with_check
FROM pg_policies
WHERE schemaname = 'public' AND tablename IN ('profiles', 'coin_withdrawal_requests', 'coin_transactions', 'ctg_wallets')
ORDER BY tablename, cmd, policyname;

-- Après la migration : aucune écriture pour anon / authenticated sur les trois tables d'argent.
SELECT table_name, grantee, string_agg(privilege_type, ', ' ORDER BY privilege_type) AS droits
FROM information_schema.role_table_grants
WHERE table_schema = 'public' AND table_name IN ('coin_withdrawal_requests', 'coin_transactions', 'ctg_wallets')
  AND grantee IN ('anon', 'authenticated', 'PUBLIC')
GROUP BY table_name, grantee ORDER BY table_name, grantee;

-- La garde des profils : SECURITY INVOKER (prosecdef = false) après la migration, déclenchée sur INSERT et UPDATE.
SELECT p.proname, p.prosecdef AS security_definer,
       position('coins_balance' IN p.prosrc) > 0 AS garde_les_coins,
       position('stripe_onboarding_complete' IN p.prosrc) > 0 AS garde_stripe
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname = 'protect_profile_sensitive_fields';
SELECT tgname, pg_get_triggerdef(oid) AS definition
FROM pg_trigger WHERE tgrelid = 'public.profiles'::regclass AND NOT tgisinternal AND tgname LIKE 'protect_profile%';

-- Les fonctions de la migration et qui peut les exécuter.
SELECT p.oid::regprocedure AS fonction, p.prosecdef AS security_definer,
       has_function_privilege('anon', p.oid, 'EXECUTE') AS anon,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') AS compte_connecte,
       has_function_privilege('service_role', p.oid, 'EXECUTE') AS serveur
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname IN ('request_coin_withdrawal', 'decide_coin_withdrawal', 'claim_coin_withdrawal',
  'complete_coin_withdrawal', 'fail_coin_withdrawal', 'credit_coins_topup', 'coin_withdrawal_release', 'coins_eur_rate',
  'spend_user_coins')
ORDER BY 1;
-- Attendu : request (compte connecté oui, anon non) ; decide (compte connecté et serveur) ; claim, complete, fail,
-- credit_coins_topup (serveur seulement) ; coin_withdrawal_release (personne) ; coins_eur_rate (tous).
