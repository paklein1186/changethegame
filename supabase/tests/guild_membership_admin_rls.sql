-- Sécurité du module d'admin des adhésions (20261210090000_guild_membership_admin.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/guild_membership_admin_rls.sql
-- À lancer sur une base locale ou de préproduction. Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
-- 1 admin de la guilde · 2 référente de l'asbl · 3 occupante d'un siège · 4 adhérent à son nom, qui offre un siège
-- 5 responsable de la fiche de l'asbl · 6 sans lien, qui demande le badge d'une coopérative sans référent
INSERT INTO auth.users (id, email, aud, role)
SELECT ('f6000000-0000-4000-8000-00000000000' || n)::uuid, 'p' || n || '@admin-adh.test', 'authenticated', 'authenticated' FROM generate_series(1, 6) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@admin-adh.test' ON CONFLICT DO NOTHING;
INSERT INTO public.guilds (id, name, created_by_user_id, enable_membership)
VALUES ('f6000000-0000-4000-8000-0000000000a1', 'Guilde de test (admin)', 'f6000000-0000-4000-8000-000000000001', true);
INSERT INTO public.guild_members (guild_id, user_id, role) VALUES ('f6000000-0000-4000-8000-0000000000a1', 'f6000000-0000-4000-8000-000000000001', 'ADMIN') ON CONFLICT DO NOTHING;
INSERT INTO public.companies (id, name) VALUES ('f6000000-0000-4000-8000-0000000000c1', 'Asbl de test admin'), ('f6000000-0000-4000-8000-0000000000c2', 'Coopérative de test admin');
INSERT INTO public.company_members (company_id, user_id, role) VALUES ('f6000000-0000-4000-8000-0000000000c1', 'f6000000-0000-4000-8000-000000000005', 'ADMIN');
INSERT INTO public.guild_membership_plans (guild_id, code, label, base_amount_cents, per_seat, active)
VALUES ('f6000000-0000-4000-8000-0000000000a1', 'adhesion', 'Adhésion', 10000, true, true);
INSERT INTO public.guild_seat_orders (id, guild_id, plan_code, payer_entity_type, payer_entity_id, ordered_by, seats_members, seats_tiers, status, unit_amount_cents, stripe_subscription_id, current_period_end, cancel_at_period_end)
VALUES ('f6000000-0000-4000-8000-0000000000d1', 'f6000000-0000-4000-8000-0000000000a1', 'adhesion', 'COMPANY', 'f6000000-0000-4000-8000-0000000000c1',
  'f6000000-0000-4000-8000-000000000002', 2, 1, 'active', 10000, 'sub_test_admin', now() + interval '20 days', true),
  ('f6000000-0000-4000-8000-0000000000d2', 'f6000000-0000-4000-8000-0000000000a1', 'adhesion', NULL, NULL,
  'f6000000-0000-4000-8000-000000000004', 1, 1, 'active', 10000, 'sub_test_perso', now() + interval '200 days', false);
INSERT INTO public.guild_membership_codes (id, guild_id, code, slot, position, plan_code, payer_user_id, stripe_subscription_id, payer_entity_type, payer_entity_id, destination, order_id, valid_until)
SELECT ('f6000000-0000-4000-8000-0000000000e' || n)::uuid, 'f6000000-0000-4000-8000-0000000000a1', 'TEST-ADMN-000' || n, 'extra_person', n, 'adhesion', 'f6000000-0000-4000-8000-000000000002',
  'sub_test_admin', 'COMPANY', 'f6000000-0000-4000-8000-0000000000c1', CASE WHEN n = 3 THEN 'tiers' ELSE 'membres' END, 'f6000000-0000-4000-8000-0000000000d1', now() + interval '20 days'
FROM generate_series(1, 3) n;
-- Siège offert par l'adhérent 4, libre.
INSERT INTO public.guild_membership_codes (id, guild_id, code, slot, position, plan_code, payer_user_id, stripe_subscription_id, destination, order_id, valid_until)
VALUES ('f6000000-0000-4000-8000-0000000000e9', 'f6000000-0000-4000-8000-0000000000a1', 'TEST-ADMN-0009', 'extra_person', 1, 'adhesion', 'f6000000-0000-4000-8000-000000000004',
  'sub_test_perso', 'tiers', 'f6000000-0000-4000-8000-0000000000d2', now() + interval '200 days');
SELECT referent_from_payment('f6000000-0000-4000-8000-0000000000a1', 'COMPANY', 'f6000000-0000-4000-8000-0000000000c1', 'f6000000-0000-4000-8000-000000000002');
UPDATE public.guild_membership_codes c SET redeemed_by_user_id = ('f6000000-0000-4000-8000-00000000000' || x.person)::uuid, redeemed_at = now()
FROM (VALUES (1, 2), (2, 3)) x(seat, person) WHERE c.id = ('f6000000-0000-4000-8000-0000000000e' || x.seat)::uuid;
INSERT INTO public.user_guild_memberships (user_id, guild_id, role, status, plan_code, stripe_subscription_id, payer_user_id, current_period_end, membership_expires_at)
SELECT ('f6000000-0000-4000-8000-00000000000' || x.n)::uuid, 'f6000000-0000-4000-8000-0000000000a1', 'member', 'active', 'adhesion', x.sub, x.payer::uuid, now() + x.d, now() + x.d
FROM (VALUES (2, 'sub_test_admin', 'f6000000-0000-4000-8000-000000000002', interval '20 days'), (3, 'sub_test_admin', 'f6000000-0000-4000-8000-000000000002', interval '20 days'),
  (4, 'sub_test_perso', 'f6000000-0000-4000-8000-000000000004', interval '200 days')) x(n, sub, payer, d);
INSERT INTO public.guild_affiliations (guild_id, user_id, entity_type, entity_id, role, status)
VALUES ('f6000000-0000-4000-8000-0000000000a1', 'f6000000-0000-4000-8000-000000000006', 'COMPANY', 'f6000000-0000-4000-8000-0000000000c2', 'membre', 'pending'),
  ('f6000000-0000-4000-8000-0000000000a1', 'f6000000-0000-4000-8000-000000000006', 'COMPANY', 'f6000000-0000-4000-8000-0000000000c1', 'membre', 'pending');

CREATE FUNCTION pg_temp.ask(n int, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', format('{"sub":"f6000000-0000-4000-8000-00000000000%s","role":"authenticated"}', n), true);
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

DO $$
DECLARE
  g text := quote_literal('f6000000-0000-4000-8000-0000000000a1');
  o text := 'SELECT guild_membership_overview(' || g || ')::text';
  v jsonb;
BEGIN
  PERFORM pg_temp.expect('réservé aux admins de la guilde', pg_temp.ask(2, o) || ' ' || pg_temp.ask(5, o) || ' ' || pg_temp.ask(6, o), '42501 42501 42501');
  PERFORM pg_temp.expect('sans connexion, rien', has_function_privilege('anon', 'guild_membership_overview(uuid)', 'EXECUTE')::text, 'false');
  PERFORM pg_temp.expect('une guilde inconnue répond pareil', pg_temp.ask(1, 'SELECT guild_membership_overview(gen_random_uuid())::text'), '42501');
  v := pg_temp.ask(1, o)::jsonb;
  PERFORM pg_temp.expect('trois adhérents en cours', v->>'members', '3');
  PERFORM pg_temp.expect('deux payeurs : l''asbl et la personne qui paie pour elle, pas les occupants',
    (SELECT string_agg(x->>'kind' || ':' || (x->>'name') || ':' || jsonb_array_length(x->'seats'), ' ' ORDER BY x->>'kind') FROM jsonb_array_elements(v->'payers') x),
    'entity:Asbl de test admin:3 person:p4:1');
  PERFORM pg_temp.expect('aucun jeton dans la réponse', (position('TEST-ADMN' IN v::text) = 0)::text, 'true');
  PERFORM pg_temp.expect('sièges libres repérés', (SELECT count(*) FROM jsonb_path_query(v, '$.payers[*].seats[*] ? (@.occupant_id == null)'))::text, '2');
  PERFORM pg_temp.expect('l''asbl a sa référente, la commande ne se renouvelle pas',
    (SELECT (x->>'referent_name') || ':' || (x->>'renews') FROM jsonb_array_elements(v->'payers') x WHERE x->>'kind' = 'entity'), 'p2:false');
  PERFORM pg_temp.expect('l''adhérent à son nom se renouvelle par carte',
    (SELECT (x->>'renews') || ':' || (x->'methods')::text FROM jsonb_array_elements(v->'payers') x WHERE x->>'kind' = 'person'), 'true:["card"]');
  PERFORM pg_temp.expect('badges en attente : l''admin ne décide que sans référent',
    (SELECT string_agg((x->>'entity_name') || ':' || (x->>'can_decide'), ' ' ORDER BY x->>'entity_name') FROM jsonb_array_elements(v->'waiting') x),
    'Asbl de test admin:false Coopérative de test admin:true');
  PERFORM pg_temp.expect('l''admin ne décide pas encore à la place de la référente',
    pg_temp.ask(1, 'SELECT decide_affiliation(id, true)::text FROM guild_affiliations WHERE entity_id = ''f6000000-0000-4000-8000-0000000000c1'' AND status = ''pending'''), '42501');
  -- Demande vieille de quinze jours, sans réponse.
  UPDATE guild_affiliations SET created_at = now() - interval '15 days' WHERE entity_id = 'f6000000-0000-4000-8000-0000000000c1' AND status = 'pending';
  PERFORM pg_temp.expect('après 14 jours, l''admin voit la demande parmi les siennes',
    pg_temp.ask(1, 'SELECT string_agg(entity_name, '','' ORDER BY entity_name) FROM entity_requests(' || g || ')'), 'Asbl de test admin,Coopérative de test admin');
  PERFORM pg_temp.expect('la personne qui demande ne décide rien',
    pg_temp.ask(6, 'SELECT count(*)::text FROM entity_requests(' || g || ')'), '0');
  PERFORM pg_temp.expect('après 14 jours, l''admin décide',
    pg_temp.ask(1, 'SELECT decide_affiliation(id, true)::text FROM guild_affiliations WHERE entity_id = ''f6000000-0000-4000-8000-0000000000c1'' AND status = ''pending'''), '');
  PERFORM pg_temp.expect('la référente est prévenue', (SELECT string_agg(right(user_id::text, 1), ',') FROM notifications WHERE type = 'GUILD_AFFILIATION_DECIDED'), '2');
  -- Une demande refaite repart de zéro.
  UPDATE guild_affiliations SET status = 'pending', created_at = now() - interval '30 days' WHERE entity_id = 'f6000000-0000-4000-8000-0000000000c1' AND role = 'membre' AND user_id = 'f6000000-0000-4000-8000-000000000006';
  INSERT INTO guild_affiliation_events (guild_id, entity_type, entity_id, action, user_id, actor_user_id)
  VALUES ('f6000000-0000-4000-8000-0000000000a1', 'COMPANY', 'f6000000-0000-4000-8000-0000000000c1', 'requested', 'f6000000-0000-4000-8000-000000000006', 'f6000000-0000-4000-8000-000000000006');
  PERFORM pg_temp.expect('une demande refaite attend de nouveau 14 jours',
    pg_temp.ask(1, 'SELECT decide_affiliation(id, false)::text FROM guild_affiliations WHERE entity_id = ''f6000000-0000-4000-8000-0000000000c1'' AND status = ''pending'''), '42501');
  PERFORM pg_temp.expect('le journal suit le badge, la référente nommée et les sièges occupés',
    (SELECT string_agg(DISTINCT x->>'source' || ':' || (x->>'action'), ' ') FROM jsonb_array_elements(v->'journal') x), 'badge:accepted badge:referent_set seat:occupied');
END $$;
SELECT 'Module d''admin des adhésions : tous les tests passent' AS resultat;
ROLLBACK;
