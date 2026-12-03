-- Lecture du site d'une guilde (20261211090000_member_seat_profile.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/member_seat_profile_rls.sql
-- À lancer sur une base locale ou de préproduction. Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
-- 1 admin · 2 référente de l'asbl, qui occupe un siège · 3 occupante d'un siège « tiers », qui demande un autre badge
-- 4 adhérente à son nom, qui se renouvelle · 5 sans adhésion
INSERT INTO auth.users (id, email, aud, role)
SELECT ('f7000000-0000-4000-8000-00000000000' || n)::uuid, 'p' || n || '@profil-site.test', 'authenticated', 'authenticated' FROM generate_series(1, 5) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@profil-site.test' ON CONFLICT DO NOTHING;
INSERT INTO public.guilds (id, name, created_by_user_id, enable_membership)
VALUES ('f7000000-0000-4000-8000-0000000000a1', 'Guilde de test (site)', 'f7000000-0000-4000-8000-000000000001', true),
  ('f7000000-0000-4000-8000-0000000000a2', 'Ferme de test (site)', 'f7000000-0000-4000-8000-000000000001', true);
INSERT INTO public.companies (id, name, org_type) VALUES ('f7000000-0000-4000-8000-0000000000c1', 'Asbl de test site', 'ngo');
INSERT INTO public.territories (id, name) VALUES ('f7000000-0000-4000-8000-0000000000b1', 'Commune de test');
INSERT INTO public.company_territories (company_id, territory_id, is_primary) VALUES ('f7000000-0000-4000-8000-0000000000c1', 'f7000000-0000-4000-8000-0000000000b1', true);
INSERT INTO public.guild_membership_plans (guild_id, code, label, base_amount_cents, per_seat, active)
VALUES ('f7000000-0000-4000-8000-0000000000a1', 'adhesion', 'Adhésion', 10000, true, true);
INSERT INTO public.guild_seat_orders (id, guild_id, plan_code, payer_entity_type, payer_entity_id, ordered_by, seats_members, seats_tiers, status, unit_amount_cents, stripe_subscription_id, current_period_end, cancel_at_period_end)
VALUES ('f7000000-0000-4000-8000-0000000000d1', 'f7000000-0000-4000-8000-0000000000a1', 'adhesion', 'COMPANY', 'f7000000-0000-4000-8000-0000000000c1',
  'f7000000-0000-4000-8000-000000000002', 2, 1, 'active', 10000, 'sub_test_site', now() + interval '40 days', false);
INSERT INTO public.guild_membership_codes (id, guild_id, code, slot, position, plan_code, payer_user_id, stripe_subscription_id, payer_entity_type, payer_entity_id, destination, order_id, valid_until)
SELECT ('f7000000-0000-4000-8000-0000000000e' || n)::uuid, 'f7000000-0000-4000-8000-0000000000a1', 'TEST-SITE-000' || n, 'extra_person', n, 'adhesion', 'f7000000-0000-4000-8000-000000000002',
  'sub_test_site', 'COMPANY', 'f7000000-0000-4000-8000-0000000000c1', CASE WHEN n = 3 THEN 'tiers' ELSE 'membres' END, 'f7000000-0000-4000-8000-0000000000d1', now() + interval '40 days'
FROM generate_series(1, 3) n;
SELECT referent_from_payment('f7000000-0000-4000-8000-0000000000a1', 'COMPANY', 'f7000000-0000-4000-8000-0000000000c1', 'f7000000-0000-4000-8000-000000000002');
UPDATE public.guild_membership_codes c SET redeemed_by_user_id = ('f7000000-0000-4000-8000-00000000000' || x.person)::uuid, redeemed_at = now()
FROM (VALUES (1, 2), (3, 3)) x(seat, person) WHERE c.id = ('f7000000-0000-4000-8000-0000000000e' || x.seat)::uuid;
INSERT INTO public.user_guild_memberships (user_id, guild_id, role, status, plan_code, stripe_subscription_id, payer_user_id, current_period_end, membership_expires_at, cancel_at_period_end)
SELECT ('f7000000-0000-4000-8000-00000000000' || x.n)::uuid, 'f7000000-0000-4000-8000-0000000000a1', 'member', 'active', 'adhesion', x.sub, x.payer::uuid, now() + x.d, now() + x.d, false
FROM (VALUES (2, 'sub_test_site', 'f7000000-0000-4000-8000-000000000002', interval '40 days'), (3, 'sub_test_site', 'f7000000-0000-4000-8000-000000000002', interval '40 days'),
  (4, 'sub_test_elle', 'f7000000-0000-4000-8000-000000000004', interval '300 days')) x(n, sub, payer, d);
INSERT INTO public.guild_affiliations (guild_id, user_id, entity_type, entity_id, role, status)
VALUES ('f7000000-0000-4000-8000-0000000000a1', 'f7000000-0000-4000-8000-000000000003', 'GUILD', 'f7000000-0000-4000-8000-0000000000a2', 'membre', 'pending');

CREATE FUNCTION pg_temp.expect(p_label text, p_got text, p_want text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_got IS DISTINCT FROM p_want THEN RAISE EXCEPTION 'ÉCHEC : % (attendu %, obtenu %)', p_label, p_want, p_got; END IF;
  RAISE NOTICE 'OK : %', p_label;
END $$;
CREATE FUNCTION pg_temp.p(n int) RETURNS jsonb LANGUAGE sql AS $$
  SELECT member_seat_profile('f7000000-0000-4000-8000-0000000000a1', ('f7000000-0000-4000-8000-00000000000' || n)::uuid) $$;

DO $$
BEGIN
  PERFORM pg_temp.expect('réservé au serveur',
    has_function_privilege('authenticated', 'member_seat_profile(uuid, uuid)', 'EXECUTE')::text || has_function_privilege('anon', 'member_seat_profile(uuid, uuid)', 'EXECUTE')::text, 'falsefalse');
  PERFORM pg_temp.expect('la référente adhère par un siège de son asbl, qui se renouvelle',
    (SELECT concat_ws(':', a->>'via', a->'siege'->>'destination', a->'siege'->'paye_par'->>'nom', a->>'se_renouvelle') FROM (SELECT pg_temp.p(2)->'adhesion_par' a) x),
    'siege:membres:Asbl de test site:true');
  PERFORM pg_temp.expect('son badge : association, commune, référente',
    (SELECT concat_ws(':', b->>'nom', b->>'nature', b->'territoire'->>'nom', b->>'statut', b->>'referent') FROM jsonb_array_elements(pg_temp.p(2)->'appartenances') b),
    'Asbl de test site:association:Commune de test:validee:true');
  PERFORM pg_temp.expect('ses sièges : trois, deux occupés, sans aucun nom ni jeton',
    (SELECT concat_ws(':', r->'sieges'->>'total', r->'sieges'->>'occupes', r->'sieges'->>'libres') FROM jsonb_array_elements(pg_temp.p(2)->'referent_de') r)
      || ':' || (position('TEST-SITE' IN pg_temp.p(2)::text) = 0 AND position('p3' IN pg_temp.p(2)::text) = 0)::text, '3:2:1:true');
  PERFORM pg_temp.expect('l''occupante du siège « tiers » : pas le badge de l''asbl, son autre badge en attente',
    (SELECT (pg_temp.p(3)->'adhesion_par'->'siege'->>'destination') || ':' || string_agg((b->>'nom') || '=' || (b->>'statut'), ',') FROM jsonb_array_elements(pg_temp.p(3)->'appartenances') b),
    'tiers:Ferme de test (site)=en_attente');
  PERFORM pg_temp.expect('l''adhérente à son nom', (SELECT concat_ws(':', a->>'via', a->>'se_renouvelle', a->>'siege') FROM (SELECT pg_temp.p(4)->'adhesion_par' a) x), 'personnelle:true');
  PERFORM pg_temp.expect('sans adhésion, rien', pg_temp.p(5)::text, '{"referent_de": [], "adhesion_par": null, "appartenances": []}');
END $$;
SELECT 'Lecture du site : tous les tests passent' AS resultat;
ROLLBACK;
