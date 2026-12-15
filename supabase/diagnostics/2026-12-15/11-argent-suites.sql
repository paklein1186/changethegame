-- Vérification en lecture seule après la migration 20270119230000_argent_suites_retraits_sequestre.sql.
-- Rien n'est écrit ; aucune adresse e-mail, aucun montant par personne, aucun identifiant Stripe.

-- 1. Les objets de la migration sont là.
SELECT p.proname,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') AS comptes,
       has_function_privilege('anon', p.oid, 'EXECUTE') AS visiteurs
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace AND n.nspname = 'public'
WHERE p.proname IN ('mark_coin_withdrawal_paid', 'mark_coin_withdrawal_failed', 'coin_withdrawal_manual_check',
  'decide_coin_withdrawal', 'notify_platform_admins', 'alert_admins_coin_withdrawal', 'notification_write_system',
  'quest_credit_claims', 'quest_credit_refund_plan', 'quest_credit_refund', 'refund_quest_funding',
  'quest_escrow_remainder', 'decide_quest_escrow_remainder', 'settle_quest_escrow_remainders',
  'admin_quest_credit_escrows', 'home_pending_actions', 'complete_coin_withdrawal', 'fail_coin_withdrawal')
ORDER BY 1;
-- Attendu : comptes = true pour mark_*, decide_coin_withdrawal, notify_platform_admins, refund_quest_funding,
-- quest_escrow_remainder, decide_quest_escrow_remainder, admin_quest_credit_escrows, home_pending_actions ; false
-- pour les autres (complete_/fail_coin_withdrawal compris). visiteurs = false partout.

SELECT tgname FROM pg_trigger WHERE tgname IN ('trg_alert_admins_coin_withdrawal', 'trg_quest_escrow_remainder_open');
-- Attendu : 2 lignes.

SELECT relname, relrowsecurity FROM pg_class WHERE relname = 'quest_escrow_remainders';
SELECT polname, polcmd FROM pg_policy WHERE polrelid = 'public.quest_escrow_remainders'::regclass;
-- Attendu : RLS active, une seule règle, en lecture (r).

SELECT jobname, schedule, active FROM cron.job WHERE jobname = 'quest-escrow-remainders-hourly';
-- Attendu : '25 * * * *', active.

-- 2. Les textes et la sorte « À traiter » de la boucle du besoin (20270119200000) sont toujours là.
SELECT (public.notification_fr_text('questEscrowRefunded', '{"quest":"Q","credits":"3"}')).body AS texte_nouveau,
       position('need_response' IN pg_get_functiondef('public.home_pending_actions()'::regprocedure)) > 0 AS besoins_gardes,
       position('quest_escrow_remainder' IN pg_get_functiondef('public.home_pending_actions()'::regprocedure)) > 0 AS reste_ajoute;

-- 3. Retraits au virement incertain (processing), à vérifier dans Stripe puis clore à la main.
SELECT id, status, created_at, processed_at, (stripe_transfer_id IS NOT NULL) AS a_un_virement
FROM public.coin_withdrawal_requests WHERE status = 'processing' ORDER BY created_at;

-- Demandes décidées par la personne qui les avait faites (avant cette migration).
SELECT count(*) AS decidees_par_soi FROM public.coin_withdrawal_requests WHERE reviewed_by_user_id = user_id;

-- 4. Séquestres en crédits : part adossée (débits inscrits) et non adossée, par quête.
WITH c AS (
  SELECT q.id, q.title, q.status::text AS status, q.closed_at, coalesce(q.escrow_credits, 0)::bigint AS escrow,
    coalesce((SELECT sum(qf.amount) FROM public.quest_funding qf
              JOIN public.credit_transactions ct ON ct.id = qf.debit_transaction_id
                AND ct.user_id = qf.funder_user_id AND ct.amount = -qf.amount
              WHERE qf.quest_id = q.id AND qf.type = 'CREDITS' AND qf.refunded_at IS NULL AND qf.amount > 0), 0)::bigint
    + greatest(coalesce(q.credit_budget_debited, 0) - coalesce(q.credit_budget_settled, 0), 0)::bigint AS claims
  FROM public.quests q WHERE coalesce(q.escrow_credits, 0) > 0
)
SELECT id, title, status, closed_at, escrow, least(escrow, claims) AS adosse, escrow - least(escrow, claims) AS non_adosse
FROM c ORDER BY non_adosse DESC, escrow DESC;

-- 5. Quêtes closes avec un reste au séquestre (crédits, Coins, $CTG), et leur cycle de 30 jours.
SELECT q.id, q.title, q.closed_at, coalesce(q.escrow_credits, 0) AS credits, coalesce(q.coins_escrow, 0) AS coins,
       coalesce(q.ctg_escrow, 0) AS ctg, r.status AS reste, r.deadline
FROM public.quests q LEFT JOIN public.quest_escrow_remainders r ON r.quest_id = q.id
WHERE q.status::text = 'COMPLETED'
  AND (coalesce(q.escrow_credits, 0) > 0 OR coalesce(q.coins_escrow, 0) > 0 OR coalesce(q.ctg_escrow, 0) > 0)
ORDER BY q.closed_at DESC NULLS LAST;
-- Seules les quêtes closes après la migration ont une ligne « reste » ; les autres sont listées pour PA.

SELECT status, count(*) FROM public.quest_escrow_remainders GROUP BY 1 ORDER BY 1;
