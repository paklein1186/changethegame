-- Sécurité de l'espace du référent (20261209090000_seat_management.sql) : sièges repris, rendus, prolongés, rôle transmis.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/seat_management_rls.sql
-- À lancer sur une base locale ou de préproduction. Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
SELECT set_config('request.jwt.claims', '{"sub":"f5000000-0000-4000-8000-000000000001"}', true);
-- 1 admin de la guilde · 2 référente de l'asbl · 3 occupante d'un siège « membres » · 4 occupant d'un siège « tiers »
-- 5 responsable de la fiche de l'asbl · 6 sans lien
INSERT INTO auth.users (id, email, aud, role)
SELECT ('f5000000-0000-4000-8000-00000000000' || n)::uuid, 'p' || n || '@sieges.test', 'authenticated', 'authenticated' FROM generate_series(1, 6) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@sieges.test' ON CONFLICT DO NOTHING;
INSERT INTO public.guilds (id, name, created_by_user_id, enable_membership)
VALUES ('f5000000-0000-4000-8000-0000000000a1', 'Guilde de test (sièges)', 'f5000000-0000-4000-8000-000000000001', true);
INSERT INTO public.guild_members (guild_id, user_id, role) VALUES ('f5000000-0000-4000-8000-0000000000a1', 'f5000000-0000-4000-8000-000000000001', 'ADMIN') ON CONFLICT DO NOTHING;
INSERT INTO public.companies (id, name) VALUES ('f5000000-0000-4000-8000-0000000000c1', 'Asbl de test sièges');
INSERT INTO public.company_members (company_id, user_id, role) VALUES ('f5000000-0000-4000-8000-0000000000c1', 'f5000000-0000-4000-8000-000000000005', 'ADMIN');
-- Une catégorie qui exige la cotisation : reprendre un siège doit pouvoir la terminer.
INSERT INTO public.entity_roles (entity_type, entity_id, code, name, level, requires_dues)
SELECT 'guild', 'f5000000-0000-4000-8000-0000000000a1', 'adherent_test', 'Adhérent (test)', 3, true;
INSERT INTO public.guild_membership_plans (guild_id, code, label, base_amount_cents, per_seat, active, badge_codes)
VALUES ('f5000000-0000-4000-8000-0000000000a1', 'adhesion', 'Adhésion', 10000, true, true, ARRAY['adherent_test']);
INSERT INTO public.guild_seat_orders (id, guild_id, plan_code, payer_entity_type, payer_entity_id, ordered_by, seats_members, seats_tiers, status, unit_amount_cents, stripe_subscription_id, stripe_customer_id, current_period_end, cancel_at_period_end)
VALUES ('f5000000-0000-4000-8000-0000000000d1', 'f5000000-0000-4000-8000-0000000000a1', 'adhesion', 'COMPANY', 'f5000000-0000-4000-8000-0000000000c1',
  'f5000000-0000-4000-8000-000000000002', 3, 1, 'active', 10000, 'sub_test_sieges', 'cus_test', now() + interval '30 days', true);
INSERT INTO public.guild_membership_codes (id, guild_id, code, slot, position, plan_code, payer_user_id, stripe_subscription_id, payer_entity_type, payer_entity_id, destination, order_id, valid_until)
SELECT ('f5000000-0000-4000-8000-0000000000e' || n)::uuid, 'f5000000-0000-4000-8000-0000000000a1', 'TEST-SIEG-000' || n, 'extra_person', n, 'adhesion', 'f5000000-0000-4000-8000-000000000002',
  'sub_test_sieges', 'COMPANY', 'f5000000-0000-4000-8000-0000000000c1', CASE WHEN n = 4 THEN 'tiers' ELSE 'membres' END, 'f5000000-0000-4000-8000-0000000000d1', now() + interval '30 days'
FROM generate_series(1, 4) n;
SELECT referent_from_payment('f5000000-0000-4000-8000-0000000000a1', 'COMPANY', 'f5000000-0000-4000-8000-0000000000c1', 'f5000000-0000-4000-8000-000000000002');
-- Sièges occupés : 2 par la référente, 3, et 4 pour le tiers. Le siège 3 reste libre.
UPDATE public.guild_membership_codes c SET redeemed_by_user_id = ('f5000000-0000-4000-8000-00000000000' || x.person)::uuid, redeemed_at = now()
FROM (VALUES (1, 2), (2, 3), (4, 4)) x(seat, person) WHERE c.id = ('f5000000-0000-4000-8000-0000000000e' || x.seat)::uuid;
INSERT INTO public.user_guild_memberships (user_id, guild_id, role, status, plan_code, stripe_subscription_id, payer_user_id, current_period_end, membership_expires_at)
SELECT ('f5000000-0000-4000-8000-00000000000' || n)::uuid, 'f5000000-0000-4000-8000-0000000000a1', 'member', 'active', 'adhesion', 'sub_test_sieges', 'f5000000-0000-4000-8000-000000000002',
  now() + interval '30 days', now() + interval '30 days' FROM generate_series(2, 4) n;

-- Résultat d'une requête d'une seule valeur, lancée par la personne n ; code d'erreur en cas de refus.
CREATE FUNCTION pg_temp.ask(n int, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', format('{"sub":"f5000000-0000-4000-8000-00000000000%s","role":"authenticated"}', n), true);
  -- La fausse base de test lit app.role, Supabase lit les claims.
  PERFORM set_config('app.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;
  BEGIN
    EXECUTE q INTO v_out;
  EXCEPTION WHEN OTHERS THEN v_out := CASE WHEN SQLSTATE = '22023' THEN SQLERRM ELSE SQLSTATE END;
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
CREATE FUNCTION pg_temp.seat(n int) RETURNS text LANGUAGE sql AS $$ SELECT '''f5000000-0000-4000-8000-0000000000e' || n || '''' $$;

DO $$
DECLARE
  g uuid := 'f5000000-0000-4000-8000-0000000000a1'; c uuid := 'f5000000-0000-4000-8000-0000000000c1'; p text := 'f5000000-0000-4000-8000-00000000000';
  space text := 'SELECT (SELECT count(*) FROM jsonb_path_query(s, ''$[*].orders[*].seats[*]'')) || '':'' || (SELECT count(*) FROM jsonb_path_query(s, ''$[*].orders[*].seats[*].code'') x WHERE x <> ''null'') FROM seat_spaces('
    || quote_literal(g) || ') s';
  mine text := 'SELECT (SELECT count(*) FROM jsonb_path_query(s, ''$[*].orders[*].seats[*]'')) || '':'' || (SELECT count(*) FROM jsonb_path_query(s, ''$[*].orders[*].seats[*].code'') x WHERE x <> ''null'') FROM seat_spaces(NULL, ''COMPANY'', '
    || quote_literal(c) || ') s';
  v_code text;
BEGIN
  -- Lire
  PERFORM pg_temp.expect('la référente voit les quatre sièges et le jeton libre', pg_temp.ask(2, space), '4:1');
  PERFORM pg_temp.expect('le responsable de la fiche voit les sièges, pas les jetons', pg_temp.ask(5, space) || ' ' || pg_temp.ask(5, mine), '4:0 4:0');
  PERFORM pg_temp.expect('un occupant, une personne sans lien et l''admin de la guilde ne voient rien ici', pg_temp.ask(3, space) || ' ' || pg_temp.ask(6, mine) || ' ' || pg_temp.ask(1, space), '0:0 0:0 0:0');
  PERFORM pg_temp.expect('sans connexion, rien', has_function_privilege('anon', 'seat_spaces(uuid, text, uuid)', 'EXECUTE')::text, 'false');

  -- Refus
  PERFORM pg_temp.expect('une personne sans lien ne reprend pas un siège', pg_temp.ask(6, 'SELECT take_back_seat(' || pg_temp.seat(2) || ')'), '42501');
  PERFORM pg_temp.expect('un siège inconnu répond pareil', pg_temp.ask(2, 'SELECT take_back_seat(gen_random_uuid())'), '42501');
  PERFORM pg_temp.expect('un occupant ne reprend pas le siège d''un autre', pg_temp.ask(3, 'SELECT take_back_seat(' || pg_temp.seat(4) || ')'), '42501');
  PERFORM pg_temp.expect('l''admin de la guilde donne un motif', pg_temp.ask(1, 'SELECT take_back_seat(' || pg_temp.seat(2) || ')'), 'reason_missing');
  PERFORM pg_temp.expect('la référente ne rend pas le sien avant d''avoir transmis le rôle', pg_temp.ask(2, 'SELECT take_back_seat(' || pg_temp.seat(1) || ')'), 'is_referent');
  PERFORM pg_temp.expect('fonctions du serveur fermées au navigateur',
    (has_function_privilege('authenticated', 'renew_order_seats(uuid, text, timestamptz)', 'EXECUTE')
      OR has_function_privilege('authenticated', 'manages_entity_orders(uuid, text, uuid, uuid)', 'EXECUTE')
      OR has_function_privilege('authenticated', 'new_membership_code()', 'EXECUTE')
      OR has_table_privilege('authenticated', 'guild_seat_events', 'INSERT'))::text, 'false');

  -- Refaire un lien
  PERFORM pg_temp.expect('refaire le lien d''un siège libre', pg_temp.ask(2, 'SELECT take_back_seat(' || pg_temp.seat(3) || ')'), '');
  SELECT code INTO v_code FROM guild_membership_codes WHERE id = 'f5000000-0000-4000-8000-0000000000e3';
  PERFORM pg_temp.expect('le jeton a changé et garde sa forme', (v_code <> 'TEST-SIEG-0003' AND v_code ~ '^([2-9A-HJKMNP-Z]{4}-){2}[2-9A-HJKMNP-Z]{4}$')::text, 'true');

  -- Reprendre
  PERFORM pg_temp.expect('avant : adhésion, catégorie et badge de l''occupante', guild_member_level(g, (p || '3')::uuid) || ':' ||
    (SELECT count(*) FROM guild_affiliations WHERE guild_id = g AND user_id = (p || '3')::uuid AND ends_at > now()), '3:1');
  PERFORM pg_temp.expect('la référente reprend un siège', pg_temp.ask(2, 'SELECT take_back_seat(' || pg_temp.seat(2) || ')'), '');
  PERFORM pg_temp.expect('l''adhésion, la catégorie et le badge s''arrêtent', (guild_member_level(g, (p || '3')::uuid) < 2) || ':' ||
    (SELECT count(*) FROM guild_affiliations WHERE guild_id = g AND user_id = (p || '3')::uuid AND ends_at > now()) || ':' ||
    (SELECT count(*) FROM entity_member_roles WHERE user_id = (p || '3')::uuid AND expires_at > now()), 'true:0:0');
  PERFORM pg_temp.expect('plus rien ne la relie à la commande', ((SELECT count(*) FROM user_guild_plans WHERE user_id = (p || '3')::uuid AND stripe_subscription_id IS NOT NULL)
    + (SELECT count(*) FROM user_guild_memberships WHERE user_id = (p || '3')::uuid AND stripe_subscription_id IS NOT NULL))::text, '0');
  PERFORM pg_temp.expect('elle est prévenue, pas la référente', (SELECT string_agg(right(user_id::text, 1), ',') FROM notifications WHERE type = 'GUILD_SEAT_TAKEN_BACK'), '3');
  PERFORM pg_temp.expect('le siège est libre, avec un nouveau jeton', pg_temp.ask(2, space), '4:2');
  PERFORM pg_temp.expect('l''occupant d''un siège tiers le rend', pg_temp.ask(4, 'SELECT take_back_seat(' || pg_temp.seat(4) || ')'), '');
  PERFORM pg_temp.expect('la référente est prévenue', (SELECT string_agg(right(user_id::text, 1), ',' ORDER BY user_id) FROM notifications WHERE type = 'GUILD_SEAT_TAKEN_BACK'), '2,3');
  PERFORM pg_temp.expect('tout est au journal', (SELECT string_agg(action || right(user_id::text, 1), ',' ORDER BY action, user_id) FROM guild_seat_events WHERE guild_id = g AND action <> 'link_renewed'),
    'given_back4,occupied2,occupied3,occupied4,taken_back3');
  PERFORM pg_temp.expect('journal lisible par l''admin et l''entité, pas par les autres',
    (pg_temp.ask(1, 'SELECT count(*) FROM guild_seat_events')::int > 0) || ':' || (pg_temp.ask(5, 'SELECT count(*) FROM guild_seat_events')::int > 0) || ':' || pg_temp.ask(6, 'SELECT count(*) FROM guild_seat_events'), 'true:true:0');

  -- Prolonger : 3 reprend un siège, 4 a ensuite sa propre adhésion
  UPDATE guild_membership_codes SET redeemed_by_user_id = (p || '3')::uuid, redeemed_at = now() WHERE id = 'f5000000-0000-4000-8000-0000000000e2';
  UPDATE guild_membership_codes SET redeemed_by_user_id = (p || '4')::uuid, redeemed_at = now() WHERE id = 'f5000000-0000-4000-8000-0000000000e4';
  UPDATE user_guild_plans SET status = 'active', stripe_subscription_id = CASE WHEN user_id = (p || '3')::uuid THEN 'sub_test_sieges' ELSE 'sub_a_lui' END,
    current_period_end = now() + interval '30 days', membership_expires_at = now() + interval '30 days' WHERE guild_id = g AND user_id IN ((p || '3')::uuid, (p || '4')::uuid);
  INSERT INTO guild_seat_orders (id, guild_id, plan_code, payer_entity_type, payer_entity_id, ordered_by, seats_members, seats_tiers, unit_amount_cents, renews_order_id, renewed_seat_ids)
  VALUES ('f5000000-0000-4000-8000-0000000000d2', g, 'adhesion', 'COMPANY', c, (p || '2')::uuid, 2, 1, 10000, 'f5000000-0000-4000-8000-0000000000d1',
    ARRAY['f5000000-0000-4000-8000-0000000000e1', 'f5000000-0000-4000-8000-0000000000e2', 'f5000000-0000-4000-8000-0000000000e4']::uuid[]);
  PERFORM pg_temp.expect('trois sièges passent à la nouvelle commande, une seule fois',
    renew_order_seats('f5000000-0000-4000-8000-0000000000d2', 'paiement_test', now() + interval '395 days') || ':' || renew_order_seats('f5000000-0000-4000-8000-0000000000d2', 'paiement_test', now() + interval '395 days'), '3:0');
  PERFORM pg_temp.expect('mêmes occupants, sauf celui qui a sa propre adhésion',
    (SELECT string_agg(right(id::text, 1) || ':' || coalesce(right(redeemed_by_user_id::text, 1), 'libre') || ':' || position, ' ' ORDER BY position) FROM guild_membership_codes WHERE order_id = 'f5000000-0000-4000-8000-0000000000d2'), '1:2:1 2:3:2 4:libre:3');
  PERFORM pg_temp.expect('les adhésions suivent, celle du tiers ne bouge pas',
    (SELECT string_agg(right(user_id::text, 1) || ':' || stripe_subscription_id, ' ' ORDER BY user_id) FROM user_guild_plans WHERE guild_id = g), '2:paiement_test 3:paiement_test 4:sub_a_lui');
  PERFORM pg_temp.expect('l''ancienne commande est remplacée, son siège non repris garde sa date',
    (SELECT status FROM guild_seat_orders WHERE id = 'f5000000-0000-4000-8000-0000000000d1') || ':' || (SELECT valid_until < now() + interval '31 days' FROM guild_membership_codes WHERE id = 'f5000000-0000-4000-8000-0000000000e3'), 'renewed:true');
  PERFORM pg_temp.expect('une commande ordinaire ne prend aucun siège', renew_order_seats('f5000000-0000-4000-8000-0000000000d1', 'x', now())::text, '0');
  UPDATE guild_seat_orders SET status = 'active' WHERE id = 'f5000000-0000-4000-8000-0000000000d2';

  -- Gérer les commandes, transmettre le rôle
  PERFORM pg_temp.expect('paiements de l''entité : référente et responsable de la fiche seulement',
    (SELECT string_agg(manages_entity_orders(g, 'COMPANY', c, (p || n)::uuid)::text, ',' ORDER BY n) FROM generate_series(1, 6) n), 'false,true,false,false,true,false');
  DELETE FROM notifications WHERE type = 'GUILD_REFERENT_SET';
  PERFORM pg_temp.expect('la référente transmet son rôle', pg_temp.ask(2, 'SELECT set_referent(' || quote_literal(g) || ', ''COMPANY'', ' || quote_literal(c) || ', ''' || p || '3'')'), '');
  PERFORM pg_temp.expect('la nouvelle référente est prévenue', (SELECT string_agg(right(user_id::text, 1), ',') FROM notifications WHERE type = 'GUILD_REFERENT_SET'), '3');
  PERFORM pg_temp.expect('les jetons changent de mains, les sièges ne bougent pas', pg_temp.ask(3, space) || ' ' || pg_temp.ask(2, space), '4:2 0:0');
  PERFORM pg_temp.expect('l''ancienne référente peut maintenant rendre son siège', pg_temp.ask(2, 'SELECT take_back_seat(' || pg_temp.seat(1) || ')'), '');
END $$;
SELECT 'Espace du référent : tous les tests passent' AS resultat;
ROLLBACK;
