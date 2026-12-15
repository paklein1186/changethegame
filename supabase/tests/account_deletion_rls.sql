-- Suppression d'un compte (20270119120000_account_deletion.sql) : blocages, accès, effacement, ce qui reste.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/account_deletion_rls.sql
-- À lancer sur une base locale ou de préproduction. Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
-- 1 se supprime · 2 seule admin d'une guilde · 3 seul responsable d'une quête ouverte · 4 sociétaire
-- 5 dernier superadmin · 6 co-admin et co-responsable de 1 · 7 adhésion Stripe en cours · 8 réservation confirmée
-- 9 seule admin d'une organisation · 10 commande de sièges payée en son nom
CREATE FUNCTION pg_temp.u(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT ('fa000000-0000-4000-8000-' || lpad(to_hex(n), 12, '0'))::uuid $$;
CREATE FUNCTION pg_temp.e(code text) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT ('fa000000-0000-4000-8000-0000000000' || code)::uuid $$;

INSERT INTO auth.users (id, email, aud, role)
SELECT pg_temp.u(n), 'p' || n || '@suppression.test', 'authenticated', 'authenticated' FROM generate_series(1, 10) n;
INSERT INTO public.profiles (user_id, name, email)
SELECT u.id, split_part(u.email, '@', 1), u.email FROM auth.users u WHERE u.email LIKE '%@suppression.test' ON CONFLICT DO NOTHING;
UPDATE public.profiles SET bio = 'Ma présentation', avatar_url = 'https://example.test/a.png' WHERE user_id = pg_temp.u(1);

-- Guildes : a1 administrée par 1 et 6, a2 par 2 seule.
INSERT INTO public.guilds (id, name, created_by_user_id) VALUES
  (pg_temp.e('a1'), 'Guilde partagée (suppression)', pg_temp.u(1)),
  (pg_temp.e('a2'), 'Guilde de 2 (suppression)', pg_temp.u(2));
INSERT INTO public.guild_members (guild_id, user_id, role) VALUES
  (pg_temp.e('a1'), pg_temp.u(1), 'ADMIN'), (pg_temp.e('a1'), pg_temp.u(6), 'ADMIN'), (pg_temp.e('a2'), pg_temp.u(2), 'ADMIN')
ON CONFLICT DO NOTHING;

-- Quêtes ouvertes : b1 menée par 1 et 6, b2 par 3 seul.
INSERT INTO public.quests (id, title, created_by_user_id, access_mode, entry_mode) VALUES
  (pg_temp.e('b1'), 'Quête partagée (suppression)', pg_temp.u(1), 'public', 'ouvert'),
  (pg_temp.e('b2'), 'Quête de 3 (suppression)', pg_temp.u(3), 'public', 'ouvert');
INSERT INTO public.quest_participants (quest_id, user_id, role, access_level) VALUES
  (pg_temp.e('b1'), pg_temp.u(1), 'ADMIN', 'lead'), (pg_temp.e('b1'), pg_temp.u(6), 'ADMIN', 'lead');
UPDATE public.quests SET payout_user_id = pg_temp.u(1) WHERE id = pg_temp.e('b1');

-- Organisation c1 : 9 seule admin.
INSERT INTO public.companies (id, name) VALUES (pg_temp.e('c1'), 'Asbl de 9 (suppression)');
INSERT INTO public.company_members (company_id, user_id, role) VALUES (pg_temp.e('c1'), pg_temp.u(9), 'ADMIN');

-- 4 sociétaire ; 7 adhérent par Stripe ; 10 paie une commande de sièges.
INSERT INTO public.shareholdings (user_id, share_class, number_of_shares, purchase_price_per_share, total_paid)
VALUES (pg_temp.u(4), 'B', 1, 10, 10);
INSERT INTO public.user_guild_plans (user_id, guild_id, plan_code, status, current_period_end, stripe_subscription_id)
VALUES (pg_temp.u(7), pg_temp.e('a1'), 'adhesion', 'active', now() + interval '30 days', 'sub_suppression_7');
INSERT INTO public.guild_seat_orders (guild_id, plan_code, payer_entity_type, payer_entity_id, ordered_by, seats_members, seats_tiers,
  status, unit_amount_cents, stripe_subscription_id, current_period_end, cancel_at_period_end)
VALUES (pg_temp.e('a1'), 'adhesion', 'PROFILE', pg_temp.u(10), pg_temp.u(10), 1, 0, 'active', 10000, 'sub_suppression_10',
  now() + interval '30 days', false);

-- Services et réservations : 1 propose un atelier, 8 un autre ; 6 a demandé l'atelier de 1 (en attente) et réservé 8.
INSERT INTO public.services (id, title, owner_type, owner_id, provider_user_id, price_amount) VALUES
  (pg_temp.e('d1'), 'Atelier de 1', 'USER', pg_temp.u(1), pg_temp.u(1), 25),
  (pg_temp.e('d8'), 'Atelier de 8', 'USER', pg_temp.u(8), pg_temp.u(8), 25);
INSERT INTO public.bookings (id, service_id, requester_id, provider_user_id, status, amount, currency, start_date_time, end_date_time) VALUES
  (pg_temp.e('e1'), pg_temp.e('d1'), pg_temp.u(6), pg_temp.u(1), 'PENDING', 25, 'EUR', now() + interval '10 days', now() + interval '10 days 1 hour'),
  (pg_temp.e('e8'), pg_temp.e('d8'), pg_temp.u(6), pg_temp.u(8), 'ACCEPTED', 25, 'EUR', now() + interval '10 days', now() + interval '10 days 1 hour');

-- Ce qui décrit 1, et ce dont les autres dépendent.
INSERT INTO public.capabilities (owner_type, owner_id, label, label_i18n, category, source, status)
VALUES ('profile', pg_temp.u(1), 'Facilitation (suppression)', '{"en": "Facilitation"}', 'SKILLS', 'manual', 'confirmed');
INSERT INTO public.capability_inputs (user_id, cv_text) VALUES (pg_temp.u(1), 'Mon CV');
INSERT INTO public.profile_signals (user_id, signal_type, source, value, weight)
SELECT pg_temp.u(1), code, 'email', 'exemple.test', 1 FROM public.profile_signal_types LIMIT 1;
INSERT INTO public.follows (follower_id, target_type, target_id) VALUES
  (pg_temp.u(1), 'GUILD', pg_temp.e('a2')), (pg_temp.u(6), 'USER', pg_temp.u(1));
INSERT INTO public.notifications (user_id, type, title) VALUES (pg_temp.u(1), 'ENTITY_NEW_DECISION', 'Pour 1');
INSERT INTO public.feed_posts (id, author_user_id, context_type, context_id, content, visibility)
VALUES (pg_temp.e('f1'), pg_temp.u(1), 'GUILD', pg_temp.e('a1'), 'Publication de 1', 'public');
INSERT INTO public.comments (content, author_id, target_type, target_id) VALUES ('Commentaire de 1', pg_temp.u(1), 'FEED_POST', pg_temp.e('f1'));
INSERT INTO public.contribution_logs (user_id, quest_id, contribution_type, title, task_type, half_days, base_units, weight_factor, weighted_units, ip_licence)
VALUES (pg_temp.u(1), pg_temp.e('b1'), 'TIME', 'Contribution de 1', 'general', 1, 1, 1, 1, 'CC-BY-SA');
INSERT INTO public.gratitude_donations (from_user_id, to_target_type, amount_credits) VALUES (pg_temp.u(1), 'PLATFORM', 5);

-- Résultat d'une requête d'une seule valeur, lancée par la personne n ; code d'erreur en cas de refus.
CREATE FUNCTION pg_temp.ask(n int, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', pg_temp.u(n)), true);
  PERFORM set_config('app.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;
  BEGIN
    EXECUTE q INTO v_out;
  EXCEPTION WHEN OTHERS THEN v_out := SQLSTATE;
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  PERFORM set_config('app.role', '', true);
  RETURN v_out;
END $$;
-- La même chose, lancée par le serveur (clé de service).
CREATE FUNCTION pg_temp.srv(q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  PERFORM set_config('app.role', 'service_role', true);
  SET LOCAL ROLE service_role;
  BEGIN
    EXECUTE q INTO v_out;
  EXCEPTION WHEN OTHERS THEN v_out := SQLSTATE || ' ' || SQLERRM;
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  PERFORM set_config('app.role', '', true);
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
-- Les blocages d'une personne, lus par le serveur : leurs « kind » triés, séparés par des virgules.
CREATE FUNCTION pg_temp.kinds(n int) RETURNS text LANGUAGE sql AS $$
  SELECT coalesce(string_agg(DISTINCT kind, ',' ORDER BY kind), '') FROM public.account_deletion_blockers(pg_temp.u(n)) $$;

-- ── Accès ──
SELECT pg_temp.expect('perform_account_deletion : visiteur', pg_temp.can('anon', 'perform_account_deletion'), 'non');
SELECT pg_temp.expect('perform_account_deletion : compte connecté', pg_temp.can('authenticated', 'perform_account_deletion'), 'non');
SELECT pg_temp.expect('perform_account_deletion : serveur', pg_temp.can('service_role', 'perform_account_deletion'), 'oui');
SELECT pg_temp.expect('account_deletion_apply : personne, pas même le serveur', pg_temp.can('service_role', 'account_deletion_apply'), 'non');
SELECT pg_temp.expect('account_deletion_blockers : visiteur', pg_temp.can('anon', 'account_deletion_blockers'), 'non');
SELECT pg_temp.expect('account_deletion_blockers : compte connecté', pg_temp.can('authenticated', 'account_deletion_blockers'), 'oui');

SELECT pg_temp.expect('une personne connectée ne lance pas la suppression, même la sienne',
  pg_temp.ask(1, format('SELECT public.perform_account_deletion(%L)::text', pg_temp.u(1))), '42501');
SELECT pg_temp.expect('un compte ne lit pas les blocages d''un autre',
  pg_temp.ask(3, format('SELECT count(*)::text FROM public.account_deletion_blockers(%L)', pg_temp.u(2))), '42501');
SELECT pg_temp.expect('une personne lit ses propres blocages',
  pg_temp.ask(2, 'SELECT string_agg(kind || '':'' || coalesce(label, ''''), '','') FROM public.account_deletion_blockers()'),
  'sole_guild_admin:Guilde de 2 (suppression)');
SELECT pg_temp.expect('les blocages ne donnent ni montant ni identifiant Stripe',
  pg_temp.ask(7, 'SELECT string_agg(kind || '':'' || coalesce(entity_type, '''') || '':'' || coalesce(label, ''''), '','') FROM public.account_deletion_blockers()'),
  'guild_membership:guild:Guilde partagée (suppression)');

-- ── Chaque blocage refuse la suppression ──
SELECT pg_temp.expect('seule admin d''une guilde', pg_temp.kinds(2), 'sole_guild_admin');
SELECT pg_temp.expect('seul responsable d''une quête ouverte', pg_temp.kinds(3), 'sole_quest_lead');
SELECT pg_temp.expect('sociétaire', pg_temp.kinds(4), 'shareholder');
SELECT pg_temp.expect('adhésion Stripe en cours', pg_temp.kinds(7), 'guild_membership');
SELECT pg_temp.expect('réservation confirmée à venir (prestataire)', pg_temp.kinds(8), 'upcoming_booking');
SELECT pg_temp.expect('réservation confirmée à venir (demandeur)', pg_temp.kinds(6), 'upcoming_booking');
SELECT pg_temp.expect('seule admin d''une organisation', pg_temp.kinds(9), 'sole_company_admin');
SELECT pg_temp.expect('commande de sièges payée en son nom', pg_temp.kinds(10), 'seat_order');
SELECT pg_temp.expect('co-admin et co-responsable : rien ne bloque', pg_temp.kinds(1), '');

SELECT pg_temp.expect('suppression refusée tant qu''un blocage reste : ' || n,
  pg_temp.srv(format('SELECT public.perform_account_deletion(%L)->>''status''', pg_temp.u(n))), 'blocked')
FROM unnest(ARRAY[2, 3, 4, 7, 8, 9, 10]) n;
SELECT pg_temp.expect('un refus n''efface rien',
  (SELECT count(*)::text FROM public.profiles WHERE user_id IN (pg_temp.u(2), pg_temp.u(3), pg_temp.u(4), pg_temp.u(7))), '4');
UPDATE public.user_guild_plans SET cancel_at_period_end = true WHERE user_id = pg_temp.u(7);
SELECT pg_temp.expect('une adhésion résiliée en fin de période ne bloque plus', pg_temp.kinds(7), '');

-- Dernier superadmin : seulement si on peut faire de 5 le seul superadmin dans cette transaction.
DO $$
BEGIN
  DELETE FROM public.user_roles WHERE role::text = 'superadmin';
  INSERT INTO public.user_roles (user_id, role) VALUES (pg_temp.u(5), 'superadmin');
  PERFORM pg_temp.expect('dernier superadmin', pg_temp.kinds(5), 'last_superadmin');
EXCEPTION WHEN raise_exception THEN RAISE;
  WHEN OTHERS THEN RAISE NOTICE 'IGNORÉ : dernier superadmin (%)', SQLERRM;
END $$;

-- ── La suppression ──
SELECT pg_temp.expect('suppression de 1 par le serveur',
  pg_temp.srv(format('SELECT public.perform_account_deletion(%L)->>''status''', pg_temp.u(1))), 'deleted');

-- Plus aucune ligne personnelle : chaque étape « delete » du plan est vide pour 1.
DO $$
DECLARE r record; v_n bigint;
BEGIN
  FOR r IN SELECT p.table_name, p.column_name FROM public.account_deletion_plan() p
           JOIN information_schema.columns c ON c.table_schema = 'public' AND c.table_name = p.table_name AND c.column_name = p.column_name
           WHERE p.action IN ('delete', 'set_null')
  LOOP
    EXECUTE format('SELECT count(*) FROM public.%I WHERE %I::text = $1', r.table_name, r.column_name) INTO v_n USING pg_temp.u(1)::text;
    IF v_n > 0 THEN RAISE EXCEPTION 'ÉCHEC : %.% garde % ligne(s) de la personne supprimée', r.table_name, r.column_name, v_n; END IF;
  END LOOP;
  RAISE NOTICE 'OK : aucune ligne personnelle restante dans le plan';
END $$;
SELECT pg_temp.expect('profil effacé', (SELECT count(*)::text FROM public.profiles WHERE user_id = pg_temp.u(1)), '0');
SELECT pg_temp.expect('compétences et CV effacés',
  (SELECT (count(*) FILTER (WHERE t = 'c'))::text || '/' || (count(*) FILTER (WHERE t = 'i'))::text FROM (
     SELECT 'c' t FROM public.capabilities WHERE owner_id = pg_temp.u(1) UNION ALL
     SELECT 'i' FROM public.capability_inputs WHERE user_id = pg_temp.u(1)) x), '0/0');
SELECT pg_temp.expect('le service réservé est retiré et vidé, son titre reste',
  (SELECT is_deleted::text || ':' || coalesce(description, 'vide') || ':' || title FROM public.services WHERE id = pg_temp.e('d1')), 'true:vide:Atelier de 1');
SELECT pg_temp.expect('aucun service actif de la personne (celui né de sa compétence est effacé)',
  (SELECT count(*)::text FROM public.services WHERE (owner_id::text = pg_temp.u(1)::text OR provider_user_id = pg_temp.u(1)) AND NOT is_deleted), '0');
SELECT pg_temp.expect('demande en attente annulée',
  (SELECT status FROM public.bookings WHERE id = pg_temp.e('e1')), 'CANCELLED');
SELECT pg_temp.expect('ceux qui la suivaient ne la suivent plus',
  (SELECT count(*)::text FROM public.follows WHERE target_id = pg_temp.u(1)), '0');
SELECT pg_temp.expect('la guilde partagée garde son autre admin et perd son créateur',
  (SELECT coalesce(created_by_user_id::text, 'vide') FROM public.guilds WHERE id = pg_temp.e('a1')), 'vide');
SELECT pg_temp.expect('la quête ne verse plus à la personne', (SELECT coalesce(payout_user_id::text, 'vide') FROM public.quests WHERE id = pg_temp.e('b1')), 'vide');

-- Ce dont les autres dépendent reste.
SELECT pg_temp.expect('la publication reste', (SELECT count(*)::text FROM public.feed_posts WHERE id = pg_temp.e('f1')), '1');
SELECT pg_temp.expect('le commentaire reste', (SELECT count(*)::text FROM public.comments WHERE author_id = pg_temp.u(1)), '1');
SELECT pg_temp.expect('la contribution reste', (SELECT count(*)::text FROM public.contribution_logs WHERE user_id = pg_temp.u(1)), '1');
SELECT pg_temp.expect('la quête et la guilde restent',
  (SELECT count(*)::text FROM public.quests WHERE id = pg_temp.e('b1')) || (SELECT count(*)::text FROM public.guilds WHERE id = pg_temp.e('a1')), '11');
SELECT pg_temp.expect('la réservation passée reste', (SELECT count(*)::text FROM public.bookings WHERE id = pg_temp.e('e1')), '1');

-- Les clés NO ACTION ne bloquent plus l'effacement du compte de connexion.
SELECT pg_temp.expect('aucune clé NO ACTION vers le compte dans public',
  (SELECT coalesce(string_agg(con.conrelid::regclass::text, ','), '')
   FROM pg_constraint con
   WHERE con.contype = 'f' AND con.connamespace = 'public'::regnamespace AND con.confdeltype IN ('a', 'r')
     AND con.confrelid IN ('auth.users'::regclass, 'public.profiles'::regclass)), '');
DELETE FROM auth.users WHERE id = pg_temp.u(1);
SELECT pg_temp.expect('compte de connexion effacé', (SELECT count(*)::text FROM auth.users WHERE id = pg_temp.u(1)), '0');
SELECT pg_temp.expect('le don reste, sans donateur',
  (SELECT coalesce(from_user_id::text, 'vide') || ':' || amount_credits FROM public.gratitude_donations WHERE amount_credits = 5 AND to_target_type = 'PLATFORM'
   ORDER BY created_at DESC LIMIT 1), 'vide:5');

-- Relancer est sans effet.
SELECT pg_temp.expect('suppression relancée',
  pg_temp.srv(format('SELECT public.perform_account_deletion(%L)->>''status''', pg_temp.u(1))), 'deleted');

-- La part du sociétaire n'est jamais touchée.
SELECT pg_temp.expect('part intacte', (SELECT count(*)::text FROM public.shareholdings WHERE user_id = pg_temp.u(4)), '1');

-- Toute table qui porte un user_id est classée dans le plan (AGENTS.md).
SELECT pg_temp.expect('chaque colonne user_id est dans account_deletion_plan()',
  (SELECT coalesce(string_agg(c.table_name, ',' ORDER BY c.table_name), '')
   FROM information_schema.columns c
   JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name AND t.table_type = 'BASE TABLE'
   WHERE c.table_schema = 'public' AND c.column_name = 'user_id' AND c.table_name <> 'profiles'
     AND NOT EXISTS (SELECT 1 FROM public.account_deletion_plan() p WHERE p.table_name = c.table_name AND p.column_name = 'user_id')), '');

ROLLBACK;
