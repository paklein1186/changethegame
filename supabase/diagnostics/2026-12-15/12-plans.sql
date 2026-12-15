-- Vérification en lecture seule de 20270119240000_subscription_plans_server.sql (plans d'abonnement).
-- N'écrit rien, ne lit aucune adresse e-mail. À lancer après la migration.

-- 1. La migration est passée, et 20270119210000 (is_cooperative_member) avant elle.
SELECT version FROM supabase_migrations.schema_migrations
WHERE version IN ('20270119210000', '20270119240000') ORDER BY version;

-- 2. L'offre : FREE, PRO, STRUCTURE, TERRITORY_BUILDER publics, rien d'autre.
--    Attendu : FREE 2 quêtes/sem., guildes rejointes et services sans limite, 1 guilde et 1 formation créées, 20 crédits ;
--    PRO 29/290 ; STRUCTURE 12/120 par siège, 3 au moins ; TERRITORY_BUILDER « Territoire » 199/1990 ; remise 20.
SELECT code, name, is_public, monthly_price_amount, yearly_price_amount, price_per_seat, min_seats,
       member_discount_percent, free_quests_per_week, max_guild_memberships, max_services_active,
       max_guilds_created, max_courses, monthly_included_credits, stripe_price_id IS NOT NULL AS has_stripe_price
FROM public.subscription_plans
ORDER BY is_public DESC, code;

-- 3. user_subscriptions : aucune règle d'écriture (attendu : 0 ligne), et aucun droit d'écriture des comptes.
SELECT policyname, cmd FROM pg_policies
WHERE schemaname = 'public' AND tablename = 'user_subscriptions' AND cmd <> 'SELECT';
SELECT grantee, privilege_type FROM information_schema.role_table_grants
WHERE table_schema = 'public' AND table_name = 'user_subscriptions'
  AND grantee IN ('anon', 'authenticated') AND privilege_type IN ('INSERT', 'UPDATE', 'DELETE');

-- 4. Déclencheurs des limites (attendu : 6 lignes, plan_creation_stamp et plan_creation_limit sur trois tables).
SELECT event_object_table, trigger_name, action_timing, string_agg(event_manipulation, ',') AS events
FROM information_schema.triggers
WHERE trigger_schema = 'public' AND trigger_name IN ('plan_creation_stamp', 'plan_creation_limit')
GROUP BY 1, 2, 3 ORDER BY 1, 2;

-- 5. Droits d'exécution : fonctions des comptes et fonctions du serveur.
SELECT p.proname,
       has_function_privilege('anon', p.oid, 'EXECUTE') AS anon,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname IN (
  'my_plan_usage', 'buy_plan_extra', 'my_structure_payers', 'structure_seat_members', 'assign_structure_seat',
  'release_structure_seat', 'record_plan_subscription', 'record_entity_subscription', 'sync_plan_subscription',
  'end_plan_subscription', 'plan_subscription_member_status', 'set_plan_subscription_discount',
  'expire_lapsed_plan_subscriptions', 'can_pay_structure_plan', 'subscription_payer_is_member', 'plan_of_user',
  'plan_creation_used', 'plan_limits_waived', 'is_cooperative_member')
ORDER BY 1;
-- Attendu : anon = false partout ; authenticated = true pour les six premières seulement.

-- 6. Plans en cours (nombres seulement) : qui est sur un ancien plan et le garde jusqu'au terme.
SELECT sp.code, sp.is_public, count(*) AS current_rows,
       count(*) FILTER (WHERE us.stripe_subscription_id LIKE 'sub\_%') AS with_stripe,
       min(us.valid_until) AS first_end, max(us.valid_until) AS last_end
FROM public.user_subscriptions us JOIN public.subscription_plans sp ON sp.id = us.plan_id
WHERE us.is_current
GROUP BY 1, 2 ORDER BY 2 DESC, 1;

-- 7. Personnes sans ligne courante (attendu : 0 ; la base les traite comme FREE, mais handle_new_user en crée une).
SELECT count(*) AS profiles_without_current_subscription
FROM public.profiles p
WHERE NOT EXISTS (SELECT 1 FROM public.user_subscriptions us WHERE us.user_id = p.user_id AND us.is_current);

-- 8. Abonnements Structure et droits achetés (nombres seulement).
SELECT status, count(*) AS entity_subscriptions, sum(seats) AS seats FROM public.entity_subscriptions GROUP BY 1;
SELECT kind, count(*) FILTER (WHERE consumed_at IS NULL) AS open, count(*) FILTER (WHERE consumed_at IS NOT NULL) AS used
FROM public.plan_extra_allowances GROUP BY 1;

-- 9. Plan de suppression de compte : attendu 2 lignes (droits achetés effacés, créateur de Structure vidé).
SELECT * FROM public.account_deletion_plan() WHERE table_name IN ('plan_extra_allowances', 'entity_subscriptions');
