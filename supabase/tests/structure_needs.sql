-- Besoins sans quête dans Explorer › Besoins (20270118170000_structure_needs.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/structure_needs.sql
-- Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
--
--   j1 offre ouverte d'une organisation, rattachée à la commune A (province P)
--   j2 offre fermée (is_active = false) de la lectrice elle-même : la règle de lecture la lui laisse voir,
--      la liste ne la montre jamais
--   j3 offre ouverte d'une organisation supprimée : plus listée
--   j4 offre ouverte d'une personne, bénévolat, sans territoire
--   j5 offre ouverte avec une structure nommée en texte libre
BEGIN;
-- Les jeux d'essai sont écrits comme le serveur, au nom du premier compte fictif : des déclencheurs (XP à
-- l'arrivée d'un membre) refusent une écriture sans personne connectée.
SELECT set_config('request.jwt.claims', '{"sub":"f8100000-0000-4000-8000-000000000001","role":"service_role"}', true);
INSERT INTO auth.users (id, email, aud, role)
SELECT ('f8100000-0000-4000-8000-00000000000' || n)::uuid, 'p' || n || '@besoins-structures.test', 'authenticated', 'authenticated'
FROM generate_series(1, 2) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@besoins-structures.test'
ON CONFLICT (user_id) DO UPDATE SET name = EXCLUDED.name;

INSERT INTO public.territories (id, name, parent_id) VALUES
  ('f8100000-0000-4000-8000-0000000000c1', 'Province de test (besoins structures)', NULL),
  ('f8100000-0000-4000-8000-0000000000c2', 'Commune A de test (besoins structures)', 'f8100000-0000-4000-8000-0000000000c1');
INSERT INTO public.companies (id, name, is_deleted) VALUES
  ('f8100000-0000-4000-8000-0000000000d1', 'Asbl de test (besoins structures)', false),
  ('f8100000-0000-4000-8000-0000000000d2', 'Asbl supprimée (besoins structures)', true);

INSERT INTO public.job_positions (id, company_id, created_by_user_id, title, contract_type, is_active, organization_name) VALUES
  ('f8100000-0000-4000-8000-0000000000e1', 'f8100000-0000-4000-8000-0000000000d1', 'f8100000-0000-4000-8000-000000000002', 'Zbs coordination', 'part-time', true, NULL),
  ('f8100000-0000-4000-8000-0000000000e2', NULL, 'f8100000-0000-4000-8000-000000000001', 'Zbs fermee', 'full-time', false, NULL),
  ('f8100000-0000-4000-8000-0000000000e3', 'f8100000-0000-4000-8000-0000000000d2', 'f8100000-0000-4000-8000-000000000002', 'Zbs orga supprimee', 'full-time', true, NULL),
  ('f8100000-0000-4000-8000-0000000000e4', NULL, 'f8100000-0000-4000-8000-000000000002', 'Zbs benevole', 'volunteer', true, NULL),
  ('f8100000-0000-4000-8000-0000000000e5', NULL, 'f8100000-0000-4000-8000-000000000002', 'Zbs structure nommee', 'freelance', true, 'Collectif libre');
INSERT INTO public.job_position_territories (job_position_id, territory_id) VALUES
  ('f8100000-0000-4000-8000-0000000000e1', 'f8100000-0000-4000-8000-0000000000c2');

CREATE FUNCTION pg_temp.ask(n int, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  IF n = 0 THEN
    PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
    SET LOCAL ROLE anon;
  ELSE
    PERFORM set_config('request.jwt.claims', format('{"sub":"f8100000-0000-4000-8000-00000000000%s","role":"authenticated"}', n), true);
    SET LOCAL ROLE authenticated;
  END IF;
  BEGIN
    EXECUTE q INTO v_out;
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

SELECT pg_temp.expect('« Tous les besoins » : les offres ouvertes seulement, ni fermée ni d''organisation supprimée',
  pg_temp.ask(1, $q$SELECT string_agg(title, ' | ' ORDER BY title) FROM explore_open_needs('all', NULL, NULL, 'Zbs', 100, 0) WHERE need_kind = 'structure'$q$),
  'Zbs benevole | Zbs coordination | Zbs structure nommee');

SELECT pg_temp.expect('une personne sans compte voit les mêmes besoins sans quête',
  pg_temp.ask(0, $q$SELECT count(*)::text FROM explore_open_needs('all', NULL, NULL, 'Zbs', 100, 0) WHERE need_kind = 'structure'$q$),
  '3');

SELECT pg_temp.expect('le porteur : organisation, structure nommée ou personne',
  pg_temp.ask(1, $q$SELECT string_agg(bearer_type || ':' || coalesce(bearer_name, '?'), ' | ' ORDER BY title) FROM explore_open_needs('all', NULL, NULL, 'Zbs', 100, 0) WHERE need_kind = 'structure'$q$),
  'person:p2 | company:Asbl de test (besoins structures) | named:Collectif libre');

SELECT pg_temp.expect('un bénévolat est rangé dans « Bénévoles », un poste dans « Compétences »',
  pg_temp.ask(1, $q$SELECT string_agg(title, ' | ' ORDER BY title) FROM explore_open_needs('all', NULL, 'VOLUNTEER', 'Zbs', 100, 0) WHERE need_kind = 'structure'$q$),
  'Zbs benevole');

SELECT pg_temp.expect('le filtre de territoire suit les territoires contenus (province → commune)',
  pg_temp.ask(1, $q$SELECT string_agg(title, ' | ') FROM explore_open_needs('all', 'f8100000-0000-4000-8000-0000000000c1', NULL, 'Zbs', 100, 0) WHERE need_kind = 'structure'$q$),
  'Zbs coordination');

SELECT pg_temp.expect('« Pour moi et mes guildes » ne liste pas les besoins sans quête (rien à rapprocher)',
  pg_temp.ask(1, $q$SELECT count(*)::text FROM explore_open_needs('me_and_guilds', NULL, NULL, 'Zbs', 100, 0) WHERE need_kind = 'structure'$q$),
  '0');

SELECT pg_temp.expect('le total compte les besoins sans quête',
  pg_temp.ask(1, $q$SELECT (max(total_count) >= 3)::text FROM explore_open_needs('all', NULL, NULL, 'Zbs', 100, 0)$q$),
  'true');

SELECT pg_temp.expect('les territoires des offres ouvertes comptent, jusqu''à la province',
  pg_temp.ask(1, $q$SELECT string_agg(need_count::text, ',' ORDER BY name) FROM explore_open_needs_territories() WHERE name LIKE '%(besoins structures)'$q$),
  '1,1');

ROLLBACK;
