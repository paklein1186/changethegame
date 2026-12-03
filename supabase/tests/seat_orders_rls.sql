-- Sécurité des commandes de sièges (20261206150000_seat_orders.sql) et badge donné par un siège « membres ».
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/seat_orders_rls.sql
-- À lancer sur une base locale ou de préproduction. Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
SELECT set_config('request.jwt.claims', '{"sub":"d0000000-0000-4000-8000-000000000001"}', true);
-- 1 admin de la guilde · 2 autre membre · 3 référent · 4 responsable de la fiche · 5 occupant d'un siège
INSERT INTO auth.users (id, email, aud, role)
SELECT ('d0000000-0000-4000-8000-00000000000' || n)::uuid, 'p' || n || '@commandes.test', 'authenticated', 'authenticated' FROM generate_series(1, 5) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@commandes.test' ON CONFLICT DO NOTHING;
INSERT INTO public.guilds (id, name, created_by_user_id, enable_membership)
VALUES ('d0000000-0000-4000-8000-0000000000a1', 'Guilde de test (commandes)', 'd0000000-0000-4000-8000-000000000001', true);
INSERT INTO public.companies (id, name) VALUES ('d0000000-0000-4000-8000-0000000000c1', 'GAL de test'), ('d0000000-0000-4000-8000-0000000000c2', 'Sans siège');
INSERT INTO public.company_members (company_id, user_id, role) VALUES ('d0000000-0000-4000-8000-0000000000c1', 'd0000000-0000-4000-8000-000000000004', 'ADMIN');
INSERT INTO public.guild_membership_plans (guild_id, code, label, per_seat, base_amount_cents, badge_codes)
VALUES ('d0000000-0000-4000-8000-0000000000a1', 'adhesion', 'Adhésion', true, 10000, '{}');
INSERT INTO public.guild_seat_orders (id, guild_id, plan_code, payer_entity_type, payer_entity_id, ordered_by, seats_members, unit_amount_cents, status, stripe_subscription_id)
VALUES ('d0000000-0000-4000-8000-0000000000e1', 'd0000000-0000-4000-8000-0000000000a1', 'adhesion', 'COMPANY', 'd0000000-0000-4000-8000-0000000000c1',
        'd0000000-0000-4000-8000-000000000003', 2, 10000, 'active', 'sub_test_commandes');
INSERT INTO public.guild_membership_codes (guild_id, code, slot, position, plan_code, payer_user_id, stripe_subscription_id, payer_entity_type, payer_entity_id, destination, order_id, valid_until)
VALUES ('d0000000-0000-4000-8000-0000000000a1', 'TEST-CMDE-0001', 'extra_person', 1, 'adhesion', 'd0000000-0000-4000-8000-000000000003', 'sub_test_commandes',
        'COMPANY', 'd0000000-0000-4000-8000-0000000000c1', 'membres', 'd0000000-0000-4000-8000-0000000000e1', now() + interval '300 days');

CREATE FUNCTION pg_temp.try_as(n int, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_rows int; v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', format('{"sub":"d0000000-0000-4000-8000-00000000000%s","role":"authenticated"}', n), true);
  SET LOCAL ROLE authenticated;
  BEGIN
    EXECUTE q;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    v_out := 'ok:' || v_rows;
  EXCEPTION WHEN OTHERS THEN v_out := SQLSTATE;
  END;
  RESET ROLE;
  RETURN v_out;
END $$;
CREATE FUNCTION pg_temp.expect(p_label text, p_got text, p_want text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_got IS DISTINCT FROM p_want THEN RAISE EXCEPTION 'ÉCHEC : % (attendu %, obtenu %)', p_label, p_want, p_got; END IF;
  RAISE NOTICE 'OK : %', p_label;
END $$;

DO $$
DECLARE
  g uuid := 'd0000000-0000-4000-8000-0000000000a1'; c uuid := 'd0000000-0000-4000-8000-0000000000c1'; o uuid := 'd0000000-0000-4000-8000-0000000000e1';
  p text := 'd0000000-0000-4000-8000-00000000000'; see text := 'SELECT id, status FROM guild_seat_orders';
BEGIN
  PERFORM pg_temp.expect('sans référent ni siège, tout le monde peut inscrire l''entité', can_order_seats(g, 'COMPANY', 'd0000000-0000-4000-8000-0000000000c2', (p || '2')::uuid), 'ok');
  PERFORM referent_from_payment(g, 'COMPANY', c, (p || '3')::uuid);
  PERFORM pg_temp.expect('avec un référent, un autre membre ne commande pas pour elle', can_order_seats(g, 'COMPANY', c, (p || '2')::uuid), 'referent_exists');
  PERFORM pg_temp.expect('le référent et le responsable de la fiche, oui', can_order_seats(g, 'COMPANY', c, (p || '3')::uuid) || can_order_seats(g, 'COMPANY', c, (p || '4')::uuid), 'okok');
  PERFORM pg_temp.expect('entité inconnue', can_order_seats(g, 'COMPANY', g, (p || '2')::uuid), 'not_found');

  PERFORM pg_temp.expect('se fabriquer une commande payée', pg_temp.try_as(2, 'INSERT INTO guild_seat_orders (guild_id, plan_code, seats_members, unit_amount_cents, status) VALUES (''' || g || ''', ''adhesion'', 1, 1, ''active'')'), '42501');
  PERFORM pg_temp.expect('changer sa commande', pg_temp.try_as(3, 'UPDATE guild_seat_orders SET seats_members = 400'), '42501');
  PERFORM pg_temp.expect('lire la commande d''une autre entité', pg_temp.try_as(2, see), 'ok:0');
  PERFORM pg_temp.expect('le référent la lit', pg_temp.try_as(3, see), 'ok:1');
  PERFORM pg_temp.expect('le responsable de la fiche la lit, dans l''admin de l''entité', pg_temp.try_as(4, see), 'ok:1');
  PERFORM pg_temp.expect('l''admin de la guilde la lit', pg_temp.try_as(1, see), 'ok:1');
  PERFORM pg_temp.expect('personne ne lit les identifiants Stripe', pg_temp.try_as(1, 'SELECT stripe_customer_id FROM guild_seat_orders'), '42501');
  PERFORM pg_temp.expect('vérifier à la place d''un autre qui peut commander', pg_temp.try_as(2, 'SELECT can_order_seats(''' || g || ''', ''COMPANY'', ''' || c || ''', ''' || p || '3'')'), '42501');

  -- Siège « membres » occupé
  UPDATE guild_membership_codes SET redeemed_by_user_id = (p || '5')::uuid, redeemed_at = now() WHERE order_id = o;
  PERFORM pg_temp.expect('l''occupant reçoit le badge', (SELECT role || ':' || status || ':' || source FROM guild_affiliations WHERE user_id = (p || '5')::uuid), 'membre:validated:seat');
  UPDATE guild_membership_codes SET valid_until = now() + interval '600 days' WHERE order_id = o;
  PERFORM pg_temp.expect('le renouvellement le prolonge', (SELECT (ends_at > now() + interval '500 days')::text FROM guild_affiliations WHERE user_id = (p || '5')::uuid), 'true');
  PERFORM pg_temp.expect('le référent retire la personne de l''entité', pg_temp.try_as(3, 'SELECT end_affiliation((SELECT id FROM guild_affiliations WHERE user_id = ''' || p || '5''))'), 'ok:1');
  UPDATE guild_membership_codes SET valid_until = now() + interval '900 days' WHERE order_id = o;
  PERFORM pg_temp.expect('un renouvellement ne rend pas le badge', (SELECT (ends_at <= now())::text FROM guild_affiliations WHERE user_id = (p || '5')::uuid), 'true');

  -- Transmission : la commande suit l'entité
  UPDATE guild_affiliations SET ends_at = NULL WHERE user_id = (p || '5')::uuid;
  PERFORM pg_temp.expect('le responsable de la fiche transmet le rôle', pg_temp.try_as(4, 'SELECT set_referent(''' || g || ''', ''COMPANY'', ''' || c || ''', ''' || p || '5'', ''Départ'', true)'), 'ok:1');
  PERFORM pg_temp.expect('le nouveau référent lit la commande', pg_temp.try_as(5, see), 'ok:1');
  PERFORM pg_temp.expect('l''ancien ne la lit plus', pg_temp.try_as(3, see), 'ok:0');
  DELETE FROM auth.users WHERE id = (p || '3')::uuid;
  PERFORM pg_temp.expect('la commande survit au compte de qui l''a passée', (SELECT status || ':' || coalesce(ordered_by::text, 'vide') FROM guild_seat_orders WHERE id = o), 'active:vide');
END $$;
SELECT 'Commandes de sièges : tous les tests passent' AS resultat;
ROLLBACK;
