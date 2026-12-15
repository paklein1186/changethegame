-- Vérification en lecture seule de 20270119170000_admin_coin_withdrawals.sql (écran des retraits de Coins).
-- À lancer avant et après la migration dans l'éditeur SQL. N'écrit rien, ne lit aucun e-mail ni identifiant Stripe.

-- 1. Les fonctions existent, avec les bons droits.
SELECT p.proname,
       pg_get_function_identity_arguments(p.oid) AS args,
       p.prosecdef AS security_definer,
       has_function_privilege('anon', p.oid, 'EXECUTE') AS anon,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated,
       has_function_privilege('service_role', p.oid, 'EXECUTE') AS service_role
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN ('admin_coin_withdrawals', 'coin_withdrawal_notify', 'decide_coin_withdrawal',
                    'complete_coin_withdrawal', 'fail_coin_withdrawal', 'platform_pending_actions')
ORDER BY p.proname;
-- Attendu après : admin_coin_withdrawals (authenticated oui, anon non) ; coin_withdrawal_notify (personne) ;
-- decide (authenticated + service_role) ; complete / fail (service_role seulement).

-- 2. Les trois fonctions de retrait préviennent la personne ; « À traiter » a la sorte coin_withdrawal.
SELECT p.proname,
       position('coin_withdrawal_notify' IN pg_get_functiondef(p.oid)) > 0 AS notifie,
       position('''coin_withdrawal''' IN pg_get_functiondef(p.oid)) > 0 AS sorte_a_traiter
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN ('decide_coin_withdrawal', 'complete_coin_withdrawal', 'fail_coin_withdrawal', 'platform_pending_actions');
-- Attendu après : notifie = true pour les trois fonctions de retrait ; sorte_a_traiter = true pour platform_pending_actions.

-- 3. « À traiter » garde toutes ses sortes d'avant (claim, company_claim, territory_steward, report, excerpt_report,
--    distribution_concern, idea, payment_failed, new_user).
SELECT k AS sorte, position('''' || k || '''' IN pg_get_functiondef('public.platform_pending_actions()'::regprocedure)) > 0 AS presente
FROM unnest(ARRAY['claim', 'company_claim', 'territory_steward', 'coin_withdrawal', 'report', 'excerpt_report',
                  'distribution_concern', 'idea', 'payment_failed', 'new_user']) k;

-- 4. Les textes de repli : les quatre nouveaux et un ancien.
SELECT k, (public.notification_fr_text(k, '{"coins":"40","note":"","territory":"Namur"}'::jsonb)).title
FROM unnest(ARRAY['coinWithdrawalApproved', 'coinWithdrawalRejected', 'coinWithdrawalCompleted', 'coinWithdrawalFailed',
                  'territoryStewardAccepted']) k;
-- Avant la migration, la première clé lève « Unknown notification text » : lancer cette requête après seulement.

-- 5. Les demandes en attente que l'écran va montrer (nombres seulement).
SELECT status, (reserved_at IS NOT NULL) AS coins_reserves, count(*) AS demandes
FROM public.coin_withdrawal_requests
GROUP BY 1, 2
ORDER BY 1, 2;
-- Une demande « pending » sans Coins réservés date d'avant 20270119140000 : l'écran ne propose que de la refuser.
-- Une demande « processing » attend une vérification dans Stripe (virement portant metadata.withdrawal_id).
