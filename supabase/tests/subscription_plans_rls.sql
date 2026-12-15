-- Plans d'abonnement tenus par la base (20270119240000_subscription_plans_server.sql) : offre, user_subscriptions
-- fermée aux comptes, limites de création et droits achetés en crédits, sièges Structure, fonctions du serveur.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/subscription_plans_rls.sql
-- À lancer sur une base locale ou de préproduction à jour des migrations (20270119210000 comprise). Transaction annulée
-- à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
-- 1 personne sur la base gratuite (compte ancien), admin de l'organisation · 2 compte de moins de 30 jours
-- 3 membre de l'organisation · 4 personne extérieure
INSERT INTO auth.users (id, email, aud, role)
SELECT ('f9c40000-0000-4000-8000-00000000000' || n)::uuid, 'x' || n || '@plans.test', 'authenticated', 'authenticated'
FROM generate_series(1, 4) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@plans.test' ON CONFLICT DO NOTHING;
UPDATE public.profiles SET credits_balance = 20, created_at = now() - interval '90 days'
WHERE user_id IN ('f9c40000-0000-4000-8000-000000000001', 'f9c40000-0000-4000-8000-000000000003',
                  'f9c40000-0000-4000-8000-000000000004');
UPDATE public.profiles SET credits_balance = 0, created_at = now() - interval '2 days'
WHERE user_id = 'f9c40000-0000-4000-8000-000000000002';

INSERT INTO public.companies (id, name) VALUES ('f9c40000-0000-4000-8000-0000000000c1', 'Organisation (test plans)');
INSERT INTO public.company_members (company_id, user_id, role) VALUES
  ('f9c40000-0000-4000-8000-0000000000c1', 'f9c40000-0000-4000-8000-000000000001', 'ADMIN'),
  ('f9c40000-0000-4000-8000-0000000000c1', 'f9c40000-0000-4000-8000-000000000003', 'MEMBER');

CREATE FUNCTION pg_temp.ask(n int, q text, p_role text DEFAULT 'authenticated') RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  IF p_role = 'authenticated' THEN
    PERFORM set_config('request.jwt.claims', format('{"sub":"f9c40000-0000-4000-8000-00000000000%s","role":"authenticated"}', n), true);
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
CREATE FUNCTION pg_temp.u(n int) RETURNS uuid LANGUAGE sql AS $$ SELECT ('f9c40000-0000-4000-8000-00000000000' || n)::uuid $$;
CREATE FUNCTION pg_temp.quest(n int, title text) RETURNS text LANGUAGE sql AS $$
  SELECT coalesce(pg_temp.ask(n, format($q$WITH x AS (INSERT INTO public.quests (title, created_by_user_id) VALUES (%L, %L))
    SELECT 'ok'$q$, title, pg_temp.u(n))), 'ok')
$$;
CREATE FUNCTION pg_temp.plan(n int) RETURNS text LANGUAGE sql AS $$
  SELECT sp.code FROM public.user_subscriptions us JOIN public.subscription_plans sp ON sp.id = us.plan_id
  WHERE us.user_id = pg_temp.u(n) AND us.is_current
$$;
CREATE FUNCTION pg_temp.credits(n int) RETURNS text LANGUAGE sql AS $$
  SELECT credits_balance::text FROM public.profiles WHERE user_id = pg_temp.u(n)
$$;
-- Chaque compte part de la base gratuite (comme handle_new_user).
INSERT INTO public.user_subscriptions (user_id, plan_id, status, is_current)
SELECT u.id, (SELECT id FROM public.subscription_plans WHERE code = 'FREE'), 'ACTIVE', true
FROM auth.users u WHERE u.email LIKE '%@plans.test'
  AND NOT EXISTS (SELECT 1 FROM public.user_subscriptions s WHERE s.user_id = u.id AND s.is_current);

-- ---------------------------------------------------------------------------
-- 1. Droits d'exécution
-- ---------------------------------------------------------------------------
SELECT pg_temp.expect(f || ' : visiteur', pg_temp.can('anon', f), 'non'),
       pg_temp.expect(f || ' : compte connecté', pg_temp.can('authenticated', f), 'oui')
FROM unnest(ARRAY['my_plan_usage', 'buy_plan_extra', 'my_structure_payers', 'structure_seat_members',
                  'assign_structure_seat', 'release_structure_seat']) f;

SELECT pg_temp.expect(f || ' : serveur seulement', pg_temp.can('authenticated', f) || pg_temp.can('anon', f), 'nonnon')
FROM unnest(ARRAY['record_plan_subscription', 'record_entity_subscription', 'sync_plan_subscription',
                  'end_plan_subscription', 'plan_subscription_member_status', 'set_plan_subscription_discount',
                  'expire_lapsed_plan_subscriptions', 'can_pay_structure_plan', 'subscription_payer_is_member',
                  'plan_of_user', 'plan_creation_used', 'plan_limits_waived', 'plan_revert_to_free',
                  'entity_admin_of', 'entity_member_of', 'company_holds_shares', 'plan_limit_value']) f;

-- ---------------------------------------------------------------------------
-- 2. L'offre
-- ---------------------------------------------------------------------------
SELECT pg_temp.expect('quatre plans offerts',
  (SELECT string_agg(code, ',' ORDER BY code) FROM public.subscription_plans WHERE is_public), 'FREE,PRO,STRUCTURE,TERRITORY_BUILDER');
SELECT pg_temp.expect('base gratuite',
  (SELECT concat_ws('/', free_quests_per_week, coalesce(max_guild_memberships::text, '∞'), coalesce(max_services_active::text, '∞'),
                    max_courses, max_guilds_created, monthly_included_credits)
   FROM public.subscription_plans WHERE code = 'FREE'), '2/∞/∞/1/1/20');
SELECT pg_temp.expect('prix et remise',
  (SELECT string_agg(concat_ws(':', code, monthly_price_amount::numeric(10,0), yearly_price_amount::numeric(10,0), price_per_seat,
                               min_seats, member_discount_percent::numeric(5,0)), ' ' ORDER BY code)
   FROM public.subscription_plans WHERE code IN ('PRO', 'STRUCTURE', 'TERRITORY_BUILDER')),
  'PRO:29:290:false:1:20 STRUCTURE:12:120:true:3:20 TERRITORY_BUILDER:199:1990:false:1:20');
SELECT pg_temp.expect('Territoire garde son code', (SELECT name FROM public.subscription_plans WHERE code = 'TERRITORY_BUILDER'), 'Territoire');

-- ---------------------------------------------------------------------------
-- 3. user_subscriptions : aucune écriture d'un compte
-- ---------------------------------------------------------------------------
SELECT pg_temp.expect('se donner un plan : refusé', left(pg_temp.ask(4, format(
  $q$WITH x AS (INSERT INTO public.user_subscriptions (user_id, plan_id) VALUES (%L, (SELECT id FROM public.subscription_plans WHERE code = 'PRO'))) SELECT 'ok'$q$,
  pg_temp.u(4))), 5), '42501');
SELECT pg_temp.expect('changer son plan : refusé', left(pg_temp.ask(4, format(
  $q$WITH x AS (UPDATE public.user_subscriptions SET plan_id = (SELECT id FROM public.subscription_plans WHERE code = 'PRO') WHERE user_id = %L) SELECT 'ok'$q$,
  pg_temp.u(4))), 5), '42501');
SELECT pg_temp.expect('aucune règle d''écriture',
  (SELECT count(*)::text FROM pg_policies WHERE schemaname = 'public' AND tablename = 'user_subscriptions' AND cmd <> 'SELECT'), '0');

-- ---------------------------------------------------------------------------
-- 4. Quêtes : 2 par semaine, au-delà en crédits
-- ---------------------------------------------------------------------------
SELECT pg_temp.expect('1re quête', pg_temp.quest(1, 'Q1'), 'ok');
-- Une date de création choisie par le navigateur est remplacée : la quête compte dans la semaine.
SELECT pg_temp.expect('2e quête, datée de 2020', coalesce(pg_temp.ask(1, format(
  $q$WITH x AS (INSERT INTO public.quests (title, created_by_user_id, created_at) VALUES ('Q2', %L, '2020-01-01')) SELECT 'ok'$q$,
  pg_temp.u(1))), 'ok'), 'ok');
SELECT pg_temp.expect('la date est celle de la base',
  (SELECT (created_at >= public.plan_week_start())::text FROM public.quests WHERE title = 'Q2' AND created_by_user_id = pg_temp.u(1)), 'true');
SELECT pg_temp.expect('3e quête refusée', pg_temp.quest(1, 'Q3'), 'P0001 plan_limit_reached');
-- Antidater après coup ne libère rien.
SELECT pg_temp.ask(1, format($q$WITH x AS (UPDATE public.quests SET created_at = '2020-01-01' WHERE created_by_user_id = %L) SELECT 'ok'$q$, pg_temp.u(1)));
SELECT pg_temp.expect('antidater est sans effet', pg_temp.quest(1, 'Q3'), 'P0001 plan_limit_reached');
-- Appelée seule, l'admission ne consomme rien.
SELECT pg_temp.expect('admission appelée seule', coalesce(pg_temp.ask(1, format(
  $q$SELECT public.plan_limit_admit('quest', (SELECT id FROM public.quests WHERE title = 'Q1' AND created_by_user_id = %L))::text$q$,
  pg_temp.u(1))), ''), '');

SELECT pg_temp.expect('compteurs vus par la personne',
  pg_temp.ask(1, $q$SELECT (u->'usage'->'quest'->>'used') || '/' || (u->'usage'->'quest'->>'limit') || ' ' || (u->>'source')
                   FROM public.my_plan_usage() u$q$), '2/2 free');

SELECT pg_temp.expect('acheter une quête de plus',
  pg_temp.ask(1, $q$SELECT (r->>'status') || ':' || (r->>'cost') FROM public.buy_plan_extra('quest', 'f9c40000-0000-4000-8000-0000000000e1') r$q$),
  'bought:10');
SELECT pg_temp.expect('débit réel', pg_temp.credits(1), '10');
SELECT pg_temp.expect('même demande : rien de plus',
  pg_temp.ask(1, $q$SELECT r->>'status' FROM public.buy_plan_extra('quest', 'f9c40000-0000-4000-8000-0000000000e1') r$q$), 'already');
SELECT pg_temp.expect('droit non utilisé : pas de second débit',
  pg_temp.ask(1, $q$SELECT r->>'status' FROM public.buy_plan_extra('quest', 'f9c40000-0000-4000-8000-0000000000e2') r$q$), 'available');
SELECT pg_temp.expect('crédits inchangés', pg_temp.credits(1), '10');
SELECT pg_temp.expect('3e quête avec le droit acheté', pg_temp.quest(1, 'Q3'), 'ok');
SELECT pg_temp.expect('droit consommé',
  (SELECT count(*)::text FROM public.plan_extra_allowances WHERE user_id = pg_temp.u(1) AND consumed_at IS NOT NULL), '1');
SELECT pg_temp.expect('4e quête refusée', pg_temp.quest(1, 'Q4'), 'P0001 plan_limit_reached');
SELECT pg_temp.expect('sous la limite : rien n''est débité', left(pg_temp.ask(4, $q$SELECT r->>'status' FROM public.buy_plan_extra('guild', 'f9c40000-0000-4000-8000-0000000000e3') r$q$), 50),
  'not_needed');
SELECT pg_temp.expect('écrire un droit soi-même : refusé', left(pg_temp.ask(4, format(
  $q$WITH x AS (INSERT INTO public.plan_extra_allowances (user_id, kind, cost_credits, request_id) VALUES (%L, 'quest', 1, gen_random_uuid())) SELECT 'ok'$q$,
  pg_temp.u(4))), 5), '42501');

-- Un compte de moins de 30 jours n'a pas de limite (règle d'avant).
SELECT pg_temp.expect('compte récent : 3 quêtes',
  pg_temp.quest(2, 'R1') || pg_temp.quest(2, 'R2') || pg_temp.quest(2, 'R3'), 'okokok');

-- Une création faite par la base (fonction SECURITY DEFINER, serveur) n'est pas comptée ici.
INSERT INTO public.quests (title, created_by_user_id) VALUES ('Par le serveur', pg_temp.u(1));
SELECT pg_temp.expect('création par le serveur acceptée',
  (SELECT count(*)::text FROM public.quests WHERE title = 'Par le serveur' AND created_by_user_id = pg_temp.u(1)), '1');

-- ---------------------------------------------------------------------------
-- 5. Guildes et formations : une de chaque
-- ---------------------------------------------------------------------------
SELECT pg_temp.expect('1re guilde', coalesce(pg_temp.ask(3, format(
  $q$WITH x AS (INSERT INTO public.guilds (name, created_by_user_id) VALUES ('G1 (test plans)', %L)) SELECT 'ok'$q$, pg_temp.u(3))), 'ok'), 'ok');
SELECT pg_temp.expect('2e guilde refusée', pg_temp.ask(3, format(
  $q$WITH x AS (INSERT INTO public.guilds (name, created_by_user_id) VALUES ('G2 (test plans)', %L)) SELECT 'ok'$q$, pg_temp.u(3))),
  'P0001 plan_limit_reached');
SELECT pg_temp.expect('1re formation', coalesce(pg_temp.ask(3, format(
  $q$WITH x AS (INSERT INTO public.courses (title, owner_type, owner_user_id) VALUES ('F1', 'USER', %L)) SELECT 'ok'$q$, pg_temp.u(3))), 'ok'), 'ok');
SELECT pg_temp.expect('2e formation refusée', pg_temp.ask(3, format(
  $q$WITH x AS (INSERT INTO public.courses (title, owner_type, owner_user_id) VALUES ('F2', 'USER', %L)) SELECT 'ok'$q$, pg_temp.u(3))),
  'P0001 plan_limit_reached');

-- ---------------------------------------------------------------------------
-- 6. Structure : abonnement de l'organisation, sièges
-- ---------------------------------------------------------------------------
SELECT pg_temp.expect('payeur : admin et membre', public.can_pay_structure_plan(pg_temp.u(1), 'company', 'f9c40000-0000-4000-8000-0000000000c1')::text
  || public.can_pay_structure_plan(pg_temp.u(3), 'company', 'f9c40000-0000-4000-8000-0000000000c1')::text, 'truefalse');
DO $$ BEGIN
  PERFORM public.record_entity_subscription('company', 'f9c40000-0000-4000-8000-0000000000c1', 'STRUCTURE', 'month', 2,
    'sub_test_plans_e0', 'cus_test', now() + interval '30 days', false, 'f9c40000-0000-4000-8000-000000000001');
  RAISE EXCEPTION 'ÉCHEC : 2 sièges acceptés';
EXCEPTION WHEN invalid_parameter_value THEN RAISE NOTICE 'OK : moins de 3 sièges refusé';
END $$;
SELECT pg_temp.expect('abonnement Structure enregistré',
  public.record_entity_subscription('company', 'f9c40000-0000-4000-8000-0000000000c1', 'STRUCTURE', 'month', 3,
    'sub_test_plans_e1', 'cus_test', now() + interval '30 days', false, pg_temp.u(1))->>'status', 'recorded');
SELECT pg_temp.expect('relivré : sans effet',
  public.record_entity_subscription('company', 'f9c40000-0000-4000-8000-0000000000c1', 'STRUCTURE', 'month', 3,
    'sub_test_plans_e1', 'cus_test', now() + interval '30 days', false, pg_temp.u(1))->>'status', 'already');
SELECT pg_temp.expect('l''acheteur a un siège', pg_temp.plan(1), 'STRUCTURE');
SELECT pg_temp.expect('4e quête avec un siège (Pro par siège)', pg_temp.quest(1, 'Q4'), 'ok');
SELECT pg_temp.expect('l''admin lit l''abonnement',
  pg_temp.ask(1, 'SELECT count(*)::text FROM public.entity_subscriptions WHERE stripe_subscription_id = ''sub_test_plans_e1'''), '1');
SELECT pg_temp.expect('un membre ne le lit pas',
  pg_temp.ask(3, 'SELECT count(*)::text FROM public.entity_subscriptions WHERE stripe_subscription_id = ''sub_test_plans_e1'''), '0');
SELECT pg_temp.expect('structures de l''admin',
  pg_temp.ask(1, $q$SELECT entity_type || ':' || seats || ':' || seats_used || ':' || holds_shares FROM public.my_structure_payers()
                   WHERE entity_id = 'f9c40000-0000-4000-8000-0000000000c1'$q$), 'company:3:1:false');
SELECT pg_temp.expect('un membre ne donne pas de siège', left(pg_temp.ask(3, format(
  $q$SELECT public.assign_structure_seat((SELECT id FROM public.entity_subscriptions WHERE stripe_subscription_id = 'sub_test_plans_e1'), %L)->>'status'$q$,
  pg_temp.u(3))), 5), '42501');
SELECT pg_temp.expect('pas de siège hors de l''organisation', pg_temp.ask(1, format(
  $q$SELECT public.assign_structure_seat((SELECT id FROM public.entity_subscriptions WHERE stripe_subscription_id = 'sub_test_plans_e1'), %L)->>'status'$q$,
  pg_temp.u(4))), 'P0001 not_a_member');
SELECT pg_temp.expect('siège donné à un membre', pg_temp.ask(1, format(
  $q$SELECT public.assign_structure_seat((SELECT id FROM public.entity_subscriptions WHERE stripe_subscription_id = 'sub_test_plans_e1'), %L)->>'status'$q$,
  pg_temp.u(3))), 'assigned');
SELECT pg_temp.expect('le membre est en Structure', pg_temp.plan(3), 'STRUCTURE');
SELECT pg_temp.expect('2e guilde du membre avec un siège', coalesce(pg_temp.ask(3, format(
  $q$WITH x AS (INSERT INTO public.guilds (name, created_by_user_id) VALUES ('G2 (test plans)', %L)) SELECT 'ok'$q$, pg_temp.u(3))), 'ok'), 'ok');
SELECT pg_temp.expect('liste des membres pour l''admin',
  pg_temp.ask(1, $q$SELECT string_agg(has_seat::text, ',' ORDER BY name) FROM public.structure_seat_members(
    (SELECT id FROM public.entity_subscriptions WHERE stripe_subscription_id = 'sub_test_plans_e1'))$q$), 'true,true');
SELECT pg_temp.expect('le membre rend son siège', pg_temp.ask(3, format(
  $q$SELECT public.release_structure_seat((SELECT id FROM public.entity_subscriptions WHERE stripe_subscription_id = 'sub_test_plans_e1'), %L)->>'status'$q$,
  pg_temp.u(3))), 'released');
SELECT pg_temp.expect('retour à la base gratuite', pg_temp.plan(3), 'FREE');

-- Renouvellement : l'échéance des sièges suit celle de l'abonnement.
SELECT public.sync_plan_subscription('sub_test_plans_e1', now() + interval '60 days', 3);
SELECT pg_temp.expect('échéance du siège suivie',
  (SELECT (valid_until > now() + interval '59 days')::text FROM public.user_subscriptions WHERE user_id = pg_temp.u(1) AND is_current), 'true');

-- Remise sociétaire : une organisation l'a si elle détient une part, une guilde jamais.
SELECT pg_temp.expect('organisation sans part', public.subscription_payer_is_member(NULL, 'company', 'f9c40000-0000-4000-8000-0000000000c1')::text, 'false');
INSERT INTO public.shareholdings (user_id, company_id, share_class, number_of_shares, purchase_price_per_share, total_paid)
VALUES (pg_temp.u(1), 'f9c40000-0000-4000-8000-0000000000c1', 'C', 1, 3000, 3000);
SELECT pg_temp.expect('organisation sociétaire', public.subscription_payer_is_member(NULL, 'company', 'f9c40000-0000-4000-8000-0000000000c1')::text, 'true');
SELECT pg_temp.expect('une part d''organisation ne rend pas la personne sociétaire',
  public.subscription_payer_is_member(pg_temp.u(1), NULL, NULL)::text, 'false');
SELECT pg_temp.expect('statut au renouvellement',
  public.plan_subscription_member_status('sub_test_plans_e1')->>'is_member', 'true');

SELECT pg_temp.expect('fin de l''abonnement Structure', public.end_plan_subscription('sub_test_plans_e1')->>'seats_released', '1');
SELECT pg_temp.expect('l''acheteur revient à la base gratuite', pg_temp.plan(1), 'FREE');

-- ---------------------------------------------------------------------------
-- 7. Abonnement personnel : enregistré une fois, échéance, fin
-- ---------------------------------------------------------------------------
SELECT pg_temp.expect('Pro enregistré',
  public.record_plan_subscription(pg_temp.u(4), 'PRO', 'year', 'sub_test_plans_p1', now() + interval '365 days', false)->>'status', 'recorded');
SELECT pg_temp.expect('relivré', public.record_plan_subscription(pg_temp.u(4), 'PRO', 'year', 'sub_test_plans_p1', now(), false)->>'status', 'already');
SELECT pg_temp.expect('Pro courant', pg_temp.plan(4), 'PRO');
DO $$ BEGIN
  PERFORM public.record_plan_subscription('f9c40000-0000-4000-8000-000000000004', 'STRUCTURE', 'month', 'sub_test_plans_p2', now(), false);
  RAISE EXCEPTION 'ÉCHEC : Structure accepté comme plan personnel';
EXCEPTION WHEN invalid_parameter_value THEN RAISE NOTICE 'OK : Structure n''est pas un plan personnel';
END $$;
UPDATE public.user_subscriptions SET valid_until = now() - interval '1 day' WHERE stripe_subscription_id = 'sub_test_plans_p1';
SELECT pg_temp.expect('échéance passée traitée', ((public.expire_lapsed_plan_subscriptions()->>'users')::int >= 1)::text, 'true');
SELECT pg_temp.expect('base gratuite après l''échéance', pg_temp.plan(4), 'FREE');
SELECT public.sync_plan_subscription('sub_test_plans_p1', now() + interval '30 days', NULL);
SELECT pg_temp.expect('paiement en retard puis réglé : Pro revient', pg_temp.plan(4), 'PRO');
SELECT pg_temp.expect('fin', public.end_plan_subscription('sub_test_plans_p1')->>'status', 'ended');
SELECT pg_temp.expect('base gratuite après la fin', pg_temp.plan(4), 'FREE');

-- Toute table qui porte un user_id est classée dans le plan de suppression (AGENTS.md).
SELECT pg_temp.expect('plan_extra_allowances dans account_deletion_plan()',
  (SELECT count(*)::text FROM public.account_deletion_plan() WHERE table_name = 'plan_extra_allowances'), '1');

ROLLBACK;
