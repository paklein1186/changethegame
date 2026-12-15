-- Fiches d'acteurs complétées par la lecture de leur site (20270118130000_actor_enrichment.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/actor_enrichment.sql
-- Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
-- Les jeux d'essai sont écrits comme le serveur, au nom du premier compte fictif : des déclencheurs (XP à
-- l'arrivée d'un membre) refusent une écriture sans personne connectée.
SELECT set_config('request.jwt.claims', '{"sub":"f6000000-0000-4000-8000-000000000001","role":"service_role"}', true);
-- 1 la personne qui vient d'ajouter la fiche · 2 une autre personne · 3 un admin de la plateforme
-- 4 la personne qui a ajouté une fiche il y a deux jours · 5 gestionnaire d'une fiche
INSERT INTO auth.users (id, email, aud, role)
SELECT ('f6000000-0000-4000-8000-00000000000' || n)::uuid, 'p' || n || '@enrichissement.test', 'authenticated', 'authenticated'
FROM generate_series(1, 5) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@enrichissement.test'
ON CONFLICT (user_id) DO UPDATE SET name = EXCLUDED.name;
INSERT INTO public.user_roles (user_id, role) VALUES ('f6000000-0000-4000-8000-000000000003', 'admin');

-- c1 : ajoutée par 1 à l'instant, vide · c2 : ajoutée par 4 il y a deux jours · c3 : gérée par 5
-- c4 : sans gestionnaire, déjà remplie · c5 : sans site · c6 : sans gestionnaire, logo généré, rien d'autre
INSERT INTO public.companies (id, name, website_url, awaiting_claim, description, logo_url) VALUES
  ('f6000000-0000-4000-8000-0000000000c1', 'Ferme test enrichie', 'https://ferme-enrichie.example/', true, NULL, NULL),
  ('f6000000-0000-4000-8000-0000000000c2', 'Ferme test ancienne', 'https://ferme-ancienne.example/', true, NULL, NULL),
  ('f6000000-0000-4000-8000-0000000000c3', 'Coopérative test gérée', 'https://coop-geree.example/', true, NULL, NULL),
  ('f6000000-0000-4000-8000-0000000000c4', 'Association test complète', 'https://complete.example/', true,
   'Déjà décrite par la structure elle-même.', 'https://complete.example/logo.png'),
  ('f6000000-0000-4000-8000-0000000000c5', 'Collectif test sans site', NULL, true, NULL, NULL),
  ('f6000000-0000-4000-8000-0000000000c6', 'Lieu test au logo généré', 'http://lieu-genere.example', true,
   'Un lieu déjà décrit par la personne qui l''a ajouté.', 'https://api.dicebear.com/7.x/initials/svg?seed=L');
INSERT INTO public.company_members (company_id, user_id, role)
VALUES ('f6000000-0000-4000-8000-0000000000c3', 'f6000000-0000-4000-8000-000000000005', 'owner');
INSERT INTO public.actor_company_origins (company_id, user_id, created_at) VALUES
  ('f6000000-0000-4000-8000-0000000000c1', 'f6000000-0000-4000-8000-000000000001', now()),
  ('f6000000-0000-4000-8000-0000000000c2', 'f6000000-0000-4000-8000-000000000004', now() - interval '2 days'),
  ('f6000000-0000-4000-8000-0000000000c3', 'f6000000-0000-4000-8000-000000000001', now());
INSERT INTO public.topics (id, name, slug, is_deleted) VALUES
  ('f6000000-0000-4000-8000-0000000000e1', 'Thème test agriculture', 'theme-test-agri', false),
  ('f6000000-0000-4000-8000-0000000000e2', 'Thème test supprimé', 'theme-test-supprime', true);
-- La fiche « complète » a aussi un thème : sans thème, il lui manque quelque chose et la lecture s'ouvre.
INSERT INTO public.company_topics (company_id, topic_id)
VALUES ('f6000000-0000-4000-8000-0000000000c4', 'f6000000-0000-4000-8000-0000000000e1');

CREATE FUNCTION pg_temp.ask(n int, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', format('{"sub":"f6000000-0000-4000-8000-00000000000%s","role":"authenticated"}', n), true);
  SET LOCAL ROLE authenticated;
  BEGIN
    EXECUTE q INTO v_out;
  EXCEPTION WHEN OTHERS THEN v_out := SQLSTATE;
  END;
  RESET ROLE;
  RETURN v_out;
END $$;
CREATE FUNCTION pg_temp.as_service(q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  SET LOCAL ROLE service_role;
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

-- Qui déclenche
SELECT pg_temp.expect('une autre personne ne fait pas lire le site d''une fiche',
  pg_temp.ask(2, $q$SELECT begin_company_site_reading('f6000000-0000-4000-8000-0000000000c1')::text$q$), '42501');
SELECT pg_temp.expect('ajoutée il y a deux jours : ce n''est plus « venir d''ajouter »',
  pg_temp.ask(4, $q$SELECT begin_company_site_reading('f6000000-0000-4000-8000-0000000000c2')::text$q$), '42501');
SELECT pg_temp.expect('une fiche gérée ne se complète pas depuis son site',
  pg_temp.ask(1, $q$SELECT begin_company_site_reading('f6000000-0000-4000-8000-0000000000c3')::text$q$), '22023');
SELECT pg_temp.expect('la lecture ouverte rend l''adresse de la fiche et ce qui manque',
  pg_temp.ask(1, $q$SELECT (r->>'url') || ':' || (r->>'description') || (r->>'logo') || (r->>'topics')
    FROM (SELECT begin_company_site_reading('f6000000-0000-4000-8000-0000000000c1') AS r) x$q$),
  'https://ferme-enrichie.example/:truetruetrue');
SELECT pg_temp.expect('une seconde lecture dans la journée ne s''ouvre pas',
  pg_temp.ask(1, $q$SELECT coalesce(begin_company_site_reading('f6000000-0000-4000-8000-0000000000c1')::text, 'rien')$q$), 'rien');
SELECT pg_temp.expect('un admin de la plateforme ouvre une lecture sur une fiche sans gestionnaire',
  pg_temp.ask(3, $q$SELECT begin_company_site_reading('f6000000-0000-4000-8000-0000000000c2')->>'url'$q$), 'https://ferme-ancienne.example/');
SELECT pg_temp.expect('une fiche déjà remplie n''est pas relue',
  pg_temp.ask(3, $q$SELECT coalesce(begin_company_site_reading('f6000000-0000-4000-8000-0000000000c4')::text, 'rien')$q$), 'rien');
SELECT pg_temp.expect('une fiche sans site n''est pas lue',
  pg_temp.ask(3, $q$SELECT coalesce(begin_company_site_reading('f6000000-0000-4000-8000-0000000000c5')::text, 'rien')$q$), 'rien');
SELECT pg_temp.expect('personne ne lit la trace depuis le navigateur',
  pg_temp.ask(3, 'SELECT count(*)::text FROM company_site_readings'), '42501');

-- Ce qui s'écrit
SELECT pg_temp.expect('seul le serveur écrit le résultat d''une lecture',
  pg_temp.ask(1, $q$SELECT apply_company_site_reading('f6000000-0000-4000-8000-0000000000c1', 'https://ferme-enrichie.example/', 'Une ferme qui forme de nouveaux paysans.')::text$q$),
  '42501');
SELECT pg_temp.expect('sans lecture ouverte sur la même adresse, rien ne s''écrit',
  pg_temp.as_service($q$SELECT apply_company_site_reading('f6000000-0000-4000-8000-0000000000c1', 'https://ailleurs.example/', 'Une ferme qui forme de nouveaux paysans.')::text$q$),
  '22023');
SELECT pg_temp.expect('description, logo https et thème existant écrits ; thème supprimé ignoré',
  pg_temp.as_service($q$SELECT array_to_string(apply_company_site_reading('f6000000-0000-4000-8000-0000000000c1',
    'https://ferme-enrichie.example/', 'Une ferme qui forme de nouveaux paysans en maraîchage.', 'https://ferme-enrichie.example/logo.svg',
    ARRAY['f6000000-0000-4000-8000-0000000000e1', 'f6000000-0000-4000-8000-0000000000e2']::uuid[]), ',')$q$),
  'description,logo,topics');
SELECT pg_temp.expect('la fiche porte ce que son site dit',
  (SELECT description || ' | ' || logo_url || ' | ' || (SELECT string_agg(topic_id::text, ',') FROM company_topics WHERE company_id = c.id)
   FROM companies c WHERE id = 'f6000000-0000-4000-8000-0000000000c1'),
  'Une ferme qui forme de nouveaux paysans en maraîchage. | https://ferme-enrichie.example/logo.svg | f6000000-0000-4000-8000-0000000000e1');
SELECT pg_temp.expect('une lecture close ne s''écrit pas deux fois',
  pg_temp.as_service($q$SELECT apply_company_site_reading('f6000000-0000-4000-8000-0000000000c1', 'https://ferme-enrichie.example/', 'Autre texte assez long pour passer.')::text$q$),
  '22023');

-- Un champ rempli n'est jamais écrasé ; un logo généré est remplacé, mais jamais par une image générée ou http.
SELECT pg_temp.as_service($q$SELECT begin_company_site_reading('f6000000-0000-4000-8000-0000000000c6')::text$q$);
SELECT pg_temp.expect('un logo http ou généré n''est pas écrit, la description existante reste',
  pg_temp.as_service($q$SELECT coalesce(array_to_string(apply_company_site_reading('f6000000-0000-4000-8000-0000000000c6',
    'http://lieu-genere.example', 'Texte du site qui ne doit pas remplacer celui de la fiche.', 'http://lieu-genere.example/logo.png'), ','), '')$q$),
  '');
SELECT pg_temp.expect('la fiche n''a pas bougé',
  (SELECT description || ' | ' || logo_url FROM companies WHERE id = 'f6000000-0000-4000-8000-0000000000c6'),
  'Un lieu déjà décrit par la personne qui l''a ajouté. | https://api.dicebear.com/7.x/initials/svg?seed=L');
SELECT pg_temp.as_service($q$SELECT begin_company_site_reading('f6000000-0000-4000-8000-0000000000c6')::text$q$);
SELECT pg_temp.expect('le logo généré est remplacé par le vrai logo du site',
  pg_temp.as_service($q$SELECT array_to_string(apply_company_site_reading('f6000000-0000-4000-8000-0000000000c6',
    'http://lieu-genere.example', NULL, 'https://lieu-genere.example/logo.png'), ',')$q$),
  'logo');

-- Une fiche revendiquée entre l'ouverture et l'écriture ne reçoit rien.
SELECT pg_temp.ask(3, $q$SELECT begin_company_site_reading('f6000000-0000-4000-8000-0000000000c2')::text$q$);
UPDATE public.companies SET awaiting_claim = false WHERE id = 'f6000000-0000-4000-8000-0000000000c2';
SELECT pg_temp.expect('revendiquée entre-temps : rien n''est écrit',
  pg_temp.as_service($q$SELECT coalesce(array_to_string(apply_company_site_reading('f6000000-0000-4000-8000-0000000000c2',
    'https://ferme-ancienne.example/', 'Une ferme ancienne qui forme des paysans.'), ','), '')$q$),
  '');
SELECT pg_temp.expect('sa description reste vide',
  (SELECT coalesce(description, 'vide') FROM companies WHERE id = 'f6000000-0000-4000-8000-0000000000c2'), 'vide');

ROLLBACK;
