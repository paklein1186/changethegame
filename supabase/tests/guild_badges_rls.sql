-- Badges définis par chaque guilde (20261212090000_guild_badges.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/guild_badges_rls.sql
-- À lancer sur une base locale ou de préproduction. Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
-- 1 admin de la guilde · 2 et 3 membres de la guilde
INSERT INTO auth.users (id, email, aud, role)
SELECT ('f8000000-0000-4000-8000-00000000000' || n)::uuid, 'p' || n || '@badges.test', 'authenticated', 'authenticated' FROM generate_series(1, 3) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@badges.test' ON CONFLICT DO NOTHING;
-- a1 la guilde, a9 une guilde sans catégorie ; g2 un lieu, g3 un collectif ; c1 une asbl, c2 une fondation
INSERT INTO public.guilds (id, name, created_by_user_id, enable_membership, is_physical_place)
VALUES ('f8000000-0000-4000-8000-0000000000a1', 'Guilde de test (badges)', 'f8000000-0000-4000-8000-000000000001', true, false),
  ('f8000000-0000-4000-8000-0000000000a9', 'Autre guilde (badges)', 'f8000000-0000-4000-8000-000000000001', true, false),
  ('f8000000-0000-4000-8000-0000000000b2', 'Lieu de test (badges)', 'f8000000-0000-4000-8000-000000000001', false, true),
  ('f8000000-0000-4000-8000-0000000000b3', 'Collectif de test (badges)', 'f8000000-0000-4000-8000-000000000001', false, false);
INSERT INTO public.guild_members (guild_id, user_id, role)
VALUES ('f8000000-0000-4000-8000-0000000000a1', 'f8000000-0000-4000-8000-000000000001', 'ADMIN'),
  ('f8000000-0000-4000-8000-0000000000a1', 'f8000000-0000-4000-8000-000000000002', 'MEMBER'),
  ('f8000000-0000-4000-8000-0000000000a1', 'f8000000-0000-4000-8000-000000000003', 'MEMBER') ON CONFLICT DO NOTHING;
INSERT INTO public.companies (id, name, org_type)
VALUES ('f8000000-0000-4000-8000-0000000000c1', 'Asbl de test badges', 'ngo'), ('f8000000-0000-4000-8000-0000000000c2', 'Fondation de test badges', 'foundation');
INSERT INTO public.entity_roles (id, entity_type, entity_id, name, duration, duration_months)
VALUES ('f8000000-0000-4000-8000-0000000000d1', 'guild', 'f8000000-0000-4000-8000-0000000000a1', 'Bénévole', 'months', 12),
  ('f8000000-0000-4000-8000-0000000000d2', 'guild', 'f8000000-0000-4000-8000-0000000000a1', 'Mission', 'on_assign', NULL);

CREATE FUNCTION pg_temp.ask(n int, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', format('{"sub":"f8000000-0000-4000-8000-00000000000%s","role":"authenticated"}', n), true);
  SET LOCAL ROLE authenticated;
  BEGIN
    EXECUTE q INTO v_out;
  EXCEPTION WHEN OTHERS THEN v_out := CASE WHEN SQLSTATE = '22023' THEN SQLERRM ELSE SQLSTATE END;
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

-- Catégories d'appartenance
SELECT pg_temp.expect('un membre ne définit pas les catégories',
  pg_temp.ask(2, $q$SELECT save_affiliation_categories('f8000000-0000-4000-8000-0000000000a1', '[{"name":"Lieux","natures":["lieu"]}]')::text$q$), '42501');
SELECT pg_temp.expect('l''admin définit deux catégories',
  pg_temp.ask(1, $q$SELECT save_affiliation_categories('f8000000-0000-4000-8000-0000000000a1',
    '[{"name":"Lieux","color":"#0f766e","natures":["lieu"]},{"name":"Organisations","natures":["association","fondation"]}]')::text$q$), '');
SELECT pg_temp.expect('une nature dans deux catégories est refusée',
  pg_temp.ask(1, $q$SELECT save_affiliation_categories('f8000000-0000-4000-8000-0000000000a1',
    '[{"name":"Lieux","natures":["lieu"]},{"name":"Tout","natures":["lieu","reseau"]}]')::text$q$), '23505');
SELECT pg_temp.expect('une nature inconnue est refusée',
  pg_temp.ask(1, $q$SELECT save_affiliation_categories('f8000000-0000-4000-8000-0000000000a1', '[{"name":"Autres","natures":["planete"]}]')::text$q$), '23514');
SELECT pg_temp.expect('un enregistrement refusé garde les catégories en place, dans l''ordre',
  pg_temp.ask(2, $q$SELECT string_agg(name || ':' || array_to_string(natures, ','), ' | ' ORDER BY sort_order) FROM guild_affiliation_categories
    WHERE guild_id = 'f8000000-0000-4000-8000-0000000000a1'$q$), 'Lieux:lieu | Organisations:association,fondation');
SELECT pg_temp.expect('un membre n''écrit pas directement dans les catégories',
  pg_temp.ask(2, $q$INSERT INTO guild_affiliation_categories (guild_id, name) VALUES ('f8000000-0000-4000-8000-0000000000a1', 'X') RETURNING id::text$q$), '42501');
SET LOCAL ROLE anon;
SELECT pg_temp.expect('une personne non connectée lit les catégories (affichées avec les badges)',
  (SELECT count(*)::text FROM guild_affiliation_categories WHERE guild_id = 'f8000000-0000-4000-8000-0000000000a1'), '2');
RESET ROLE;

-- Une nature hors catégorie ne peut plus être demandée ni payée
SELECT pg_temp.expect('badge d''un collectif refusé : la guilde ne range pas cette nature',
  pg_temp.ask(2, $q$SELECT request_affiliation('f8000000-0000-4000-8000-0000000000a1', 'GUILD', 'f8000000-0000-4000-8000-0000000000b3')$q$), 'nature_not_accepted');
SELECT pg_temp.expect('badge d''une asbl demandé',
  pg_temp.ask(2, $q$SELECT request_affiliation('f8000000-0000-4000-8000-0000000000a1', 'COMPANY', 'f8000000-0000-4000-8000-0000000000c1')$q$), 'pending');
SELECT pg_temp.expect('une guilde sans catégorie accepte toutes les natures',
  guild_accepts_entity('f8000000-0000-4000-8000-0000000000a9', 'GUILD', 'f8000000-0000-4000-8000-0000000000b3')::text, 'true');
SELECT pg_temp.expect('commande de sièges refusée pour un collectif',
  can_order_seats('f8000000-0000-4000-8000-0000000000a1', 'GUILD', 'f8000000-0000-4000-8000-0000000000b3', 'f8000000-0000-4000-8000-000000000003'), 'nature_not_accepted');
SELECT pg_temp.expect('commande de sièges possible pour un lieu',
  can_order_seats('f8000000-0000-4000-8000-0000000000a1', 'GUILD', 'f8000000-0000-4000-8000-0000000000b2', 'f8000000-0000-4000-8000-000000000003'), 'ok');
SELECT pg_temp.expect('le site lit la catégorie de l''appartenance',
  member_seat_profile('f8000000-0000-4000-8000-0000000000a1', 'f8000000-0000-4000-8000-000000000002')->'appartenances'->0->'categorie'->>'nom', 'Organisations');
SELECT pg_temp.expect('l''appartenance ne donne aucun niveau de plus',
  guild_member_level('f8000000-0000-4000-8000-0000000000a1', 'f8000000-0000-4000-8000-000000000002')::text,
  guild_member_level('f8000000-0000-4000-8000-0000000000a1', 'f8000000-0000-4000-8000-000000000003')::text);

-- La guilde change ses catégories : la demande en cours reste, une nouvelle nature redevient possible
SELECT pg_temp.expect('l''admin retire les organisations',
  pg_temp.ask(1, $q$SELECT save_affiliation_categories('f8000000-0000-4000-8000-0000000000a1', '[{"name":"Lieux","natures":["lieu","collectif"]}]')::text$q$), '');
SELECT pg_temp.expect('la demande déjà faite n''est pas touchée',
  pg_temp.ask(2, $q$SELECT request_affiliation('f8000000-0000-4000-8000-0000000000a1', 'COMPANY', 'f8000000-0000-4000-8000-0000000000c1')$q$), 'pending');
SELECT pg_temp.expect('le collectif est maintenant accepté',
  pg_temp.ask(3, $q$SELECT request_affiliation('f8000000-0000-4000-8000-0000000000a1', 'GUILD', 'f8000000-0000-4000-8000-0000000000b3')$q$), 'pending');
SELECT pg_temp.expect('sans catégorie de l''asbl, le site ne lui en donne pas',
  member_seat_profile('f8000000-0000-4000-8000-0000000000a1', 'f8000000-0000-4000-8000-000000000002')->'appartenances'->0->>'categorie', NULL);

-- Description et durée des badges de la guilde
SELECT pg_temp.expect('l''admin décrit un badge',
  pg_temp.ask(1, $q$UPDATE entity_roles SET family = 'carte', how_obtained = 'Demande depuis l''espace membre', validated_by = 'Lead du bureau',
    opens = 'Le bureau et ses missions' WHERE id = 'f8000000-0000-4000-8000-0000000000d1' RETURNING family$q$), 'carte');
SELECT pg_temp.expect('une famille inconnue est refusée',
  pg_temp.ask(1, $q$UPDATE entity_roles SET family = 'honneur' WHERE id = 'f8000000-0000-4000-8000-0000000000d1' RETURNING family$q$), '23514');
SELECT pg_temp.expect('une durée en mois sans nombre de mois est refusée',
  pg_temp.ask(1, $q$UPDATE entity_roles SET duration_months = NULL WHERE id = 'f8000000-0000-4000-8000-0000000000d1' RETURNING id::text$q$), '23514');
SELECT pg_temp.expect('badge de 12 mois : la fin est posée à l''attribution',
  pg_temp.ask(1, $q$INSERT INTO entity_member_roles (entity_role_id, user_id) VALUES ('f8000000-0000-4000-8000-0000000000d1', 'f8000000-0000-4000-8000-000000000002')
    RETURNING (expires_at BETWEEN now() + interval '364 days' AND now() + interval '367 days')::text$q$), 'true');
SELECT pg_temp.expect('badge à date choisie : refusé sans date',
  pg_temp.ask(1, $q$INSERT INTO entity_member_roles (entity_role_id, user_id) VALUES ('f8000000-0000-4000-8000-0000000000d2', 'f8000000-0000-4000-8000-000000000002') RETURNING id::text$q$), '23514');
SELECT pg_temp.expect('badge à date choisie : accepté avec une date',
  pg_temp.ask(1, $q$INSERT INTO entity_member_roles (entity_role_id, user_id, expires_at) VALUES ('f8000000-0000-4000-8000-0000000000d2', 'f8000000-0000-4000-8000-000000000002', now() + interval '3 months') RETURNING 'ok'$q$), 'ok');
INSERT INTO entity_member_roles (entity_role_id, user_id) VALUES ('f8000000-0000-4000-8000-0000000000d2', 'f8000000-0000-4000-8000-000000000003');
SELECT pg_temp.expect('le serveur peut attribuer sans date',
  (SELECT count(*)::text FROM entity_member_roles WHERE entity_role_id = 'f8000000-0000-4000-8000-0000000000d2' AND expires_at IS NULL), '1');

SELECT 'Tous les contrôles des badges sont passés' AS resultat;
ROLLBACK;
