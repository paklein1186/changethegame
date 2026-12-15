-- Méthodologies proposées par l'assistant (20270118140000_methodology_proposals.sql) : déposées dans « Mon assistant »,
-- jamais créées ni publiées sans la personne, sans doublon d'une méthodologie existante.
-- Et les variantes publiées au nom d'une structure (20270118150000_methodology_variant_publisher.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/methodology_proposals.sql
-- Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
-- Les jeux d'essai sont écrits comme le serveur, au nom du premier compte fictif : des déclencheurs (XP à
-- l'arrivée d'un membre) refusent une écriture sans personne connectée.
SELECT set_config('request.jwt.claims', '{"sub":"fa140000-0000-4000-8000-000000000001","role":"service_role"}', true);
-- a1 admin de la guilde et de l'organisation, m2 simple membre de la guilde.
INSERT INTO auth.users (id, email, aud, role) VALUES
  ('fa140000-0000-4000-8000-000000000001', 'a1@methodo-prop.test', 'authenticated', 'authenticated'),
  ('fa140000-0000-4000-8000-000000000002', 'm2@methodo-prop.test', 'authenticated', 'authenticated');
INSERT INTO public.guilds (id, name, type, created_by_user_id)
VALUES ('fa140000-0000-4000-8000-0000000000a1', 'Réseau de test méthodes', 'NETWORK', 'fa140000-0000-4000-8000-000000000001');
INSERT INTO public.guild_members (guild_id, user_id, role) VALUES
  ('fa140000-0000-4000-8000-0000000000a1', 'fa140000-0000-4000-8000-000000000001', 'ADMIN'),
  ('fa140000-0000-4000-8000-0000000000a1', 'fa140000-0000-4000-8000-000000000002', 'MEMBER')
ON CONFLICT DO NOTHING;
INSERT INTO public.companies (id, name) VALUES ('fa140000-0000-4000-8000-0000000000c1', 'Coopérative de test méthodes');
INSERT INTO public.company_members (company_id, user_id, role) VALUES
  ('fa140000-0000-4000-8000-0000000000c1', 'fa140000-0000-4000-8000-000000000001', 'ADMIN');
INSERT INTO public.topics (id, name, slug) VALUES ('fa140000-0000-4000-8000-0000000000e1', 'Maison test méthodes', 'maison-test-methodes');
INSERT INTO public.methodologies (id, slug, title, created_by)
VALUES ('fa140000-0000-4000-8000-0000000000f1', 'fresque-test-existante', 'Fresque test existante', 'fa140000-0000-4000-8000-000000000001');

CREATE FUNCTION pg_temp.ask(p_user text, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  IF p_user IS NULL THEN
    SET LOCAL ROLE anon;
  ELSE
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
  END IF;
  BEGIN
    EXECUTE q INTO v_out;
  EXCEPTION WHEN OTHERS THEN v_out := SQLSTATE;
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

-- ─── Dépôt ────────────────────────────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.expect('un visiteur ne propose pas',
  pg_temp.ask(NULL, $q$SELECT public.propose_methodologies('[{"title":"Atelier test"}]')::text$q$), '42501');
SELECT pg_temp.expect('l''origine est contrôlée',
  pg_temp.ask('fa140000-0000-4000-8000-000000000002', $q$SELECT public.propose_methodologies('[{"title":"Atelier test"}]', 'space2')::text$q$), '22023');
SELECT pg_temp.expect('une méthodologie déposée, avec maison, facettes et publics',
  pg_temp.ask('fa140000-0000-4000-8000-000000000002', $q$SELECT jsonb_array_length(public.propose_methodologies(
    '[{"title":"Atelier des crues","summary":"Un atelier","topic_ids":["fa140000-0000-4000-8000-0000000000e1"],
       "facets":[{"kind":"hazard","code":"inondation"}],"audiences":["Élus","élus"],"source_visibility":"interne"}]')->'saved')::text$q$),
  '1');
SELECT pg_temp.expect('elle attend la personne : ni quête, ni guilde, publics dédoublonnés',
  (SELECT concat_ws(',', status, (quest_id IS NULL)::text, (guild_id IS NULL)::text, payload->'audiences', source_visibility)
   FROM public.assistant_proposals WHERE user_id = 'fa140000-0000-4000-8000-000000000002' AND kind = 'methodologie'),
  'pending,true,true,["Élus"],interne');
SELECT pg_temp.expect('pas deux fois la même proposition',
  pg_temp.ask('fa140000-0000-4000-8000-000000000002', $q$SELECT public.propose_methodologies('[{"title":"Atelier des CRUES !"}]')#>>'{skipped,0,reason}'$q$),
  'already_proposed');
SELECT pg_temp.expect('une méthodologie existante revient dans existing, sans proposition',
  pg_temp.ask('fa140000-0000-4000-8000-000000000002', $q$SELECT public.propose_methodologies('[{"title":"Fresque Test Existante"}]')#>>'{existing,0,methodology_id}'$q$),
  'fa140000-0000-4000-8000-0000000000f1');
SELECT pg_temp.expect('… ou se propose quand la personne dit que c''en est une autre',
  pg_temp.ask('fa140000-0000-4000-8000-000000000002', $q$SELECT jsonb_array_length(public.propose_methodologies('[{"title":"Fresque test existante","really_different":true}]')->'saved')::text$q$),
  '1');
SELECT pg_temp.expect('une variante de l''existante se propose',
  pg_temp.ask('fa140000-0000-4000-8000-000000000002', $q$SELECT jsonb_array_length(public.propose_methodologies('[{"title":"Fresque test pour enfants","variant_of":"fa140000-0000-4000-8000-0000000000f1"}]')->'saved')::text$q$),
  '1');
SELECT pg_temp.expect('une variante garde l''original lisible',
  (SELECT payload->>'variant_of_slug' FROM public.assistant_proposals WHERE payload->>'title' = 'Fresque test pour enfants'),
  'fresque-test-existante');
SELECT pg_temp.expect('une variante d''une méthodologie inconnue est écartée',
  pg_temp.ask('fa140000-0000-4000-8000-000000000002', $q$SELECT public.propose_methodologies('[{"title":"Autre variante","variant_of":"fa140000-0000-4000-8000-0000000000ff"}]')#>>'{skipped,0,reason}'$q$),
  'variant_parent_not_found');
SELECT pg_temp.expect('une facette inconnue est écartée',
  pg_temp.ask('fa140000-0000-4000-8000-000000000002', $q$SELECT public.propose_methodologies('[{"title":"Atelier météorite","facets":[{"kind":"hazard","code":"meteorite"}]}]')#>>'{skipped,0,reason}'$q$),
  'unknown_facet');
SELECT pg_temp.expect('une maison inconnue est écartée',
  pg_temp.ask('fa140000-0000-4000-8000-000000000002', $q$SELECT public.propose_methodologies('[{"title":"Atelier maison","topic_ids":["pas-un-uuid"]}]')#>>'{skipped,0,reason}'$q$),
  'unknown_topic');

-- ─── Structure éditrice : seulement celle qu'on administre ────────────────────────────────────────────────────────
SELECT pg_temp.expect('un simple membre ne propose pas au nom de la guilde',
  pg_temp.ask('fa140000-0000-4000-8000-000000000002', $q$SELECT public.propose_methodologies('[{"title":"Jeu du bassin","publisher_type":"GUILD","publisher_id":"fa140000-0000-4000-8000-0000000000a1"}]')#>>'{skipped,0,reason}'$q$),
  'publisher_forbidden');
SELECT pg_temp.expect('l''admin propose au nom de la guilde',
  pg_temp.ask('fa140000-0000-4000-8000-000000000001', $q$SELECT jsonb_array_length(public.propose_methodologies('[{"title":"Jeu du bassin","publisher_type":"GUILD","publisher_id":"fa140000-0000-4000-8000-0000000000a1"}]')->'saved')::text$q$),
  '1');
-- L'appel puis la lecture en deux instructions : une requête ne voit pas ce qu'une fonction écrit pendant qu'elle tourne.
SELECT pg_temp.ask('fa140000-0000-4000-8000-000000000001', $q$SELECT public.propose_methodologies(
    '[{"title":"Guide des haies","publisher_type":"COMPANY","publisher_id":"fa140000-0000-4000-8000-0000000000c1"}]')::text$q$);
SELECT pg_temp.expect('… et au nom de son organisation, avec son nom gardé pour l''écran',
  (SELECT payload->>'publisher_name' FROM public.assistant_proposals WHERE payload->>'title' = 'Guide des haies'),
  'Coopérative de test méthodes');
SELECT pg_temp.ask('fa140000-0000-4000-8000-000000000001', $q$SELECT public.propose_methodologies(
    '[{"title":"Variante éditée","variant_of":"fa140000-0000-4000-8000-0000000000f1","publisher_type":"GUILD","publisher_id":"fa140000-0000-4000-8000-0000000000a1"}]')::text$q$);
SELECT pg_temp.expect('une variante se propose aussi au nom d''une structure administrée (20270118150000)',
  (SELECT payload->>'publisher_name' FROM public.assistant_proposals WHERE payload->>'title' = 'Variante éditée'),
  'Réseau de test méthodes');
SELECT pg_temp.expect('… mais pas au nom d''une structure qu''on n''administre pas',
  pg_temp.ask('fa140000-0000-4000-8000-000000000002', $q$SELECT public.propose_methodologies('[{"title":"Variante d''un membre","variant_of":"fa140000-0000-4000-8000-0000000000f1","publisher_type":"GUILD","publisher_id":"fa140000-0000-4000-8000-0000000000a1"}]')#>>'{skipped,0,reason}'$q$),
  'publisher_forbidden');

-- ─── create_variant avec une structure éditrice (20270118150000) ──────────────────────────────────────────────────
SELECT pg_temp.expect('un simple membre ne crée pas de variante au nom de la guilde',
  pg_temp.ask('fa140000-0000-4000-8000-000000000002', $q$SELECT public.create_variant('fa140000-0000-4000-8000-0000000000f1', 'Variante du membre',
    p_publisher_guild_id => 'fa140000-0000-4000-8000-0000000000a1')::text$q$),
  '42501');
SELECT pg_temp.expect('une seule structure éditrice',
  pg_temp.ask('fa140000-0000-4000-8000-000000000001', $q$SELECT public.create_variant('fa140000-0000-4000-8000-0000000000f1', 'Variante double',
    p_publisher_guild_id => 'fa140000-0000-4000-8000-0000000000a1', p_publisher_company_id => 'fa140000-0000-4000-8000-0000000000c1')::text$q$),
  'P0001');
SELECT pg_temp.expect('l''admin de l''organisation crée une variante en son nom',
  pg_temp.ask('fa140000-0000-4000-8000-000000000001', $q$SELECT public.create_variant('fa140000-0000-4000-8000-0000000000f1', 'Fresque test coopérative',
    p_publisher_company_id => 'fa140000-0000-4000-8000-0000000000c1')->>'slug'$q$),
  'fresque-test-cooperative');
SELECT pg_temp.expect('la variante garde l''original et sa structure éditrice',
  (SELECT concat_ws(',', parent_id, publisher_company_id, (publisher_guild_id IS NULL)::text) FROM public.methodologies WHERE slug = 'fresque-test-cooperative'),
  'fa140000-0000-4000-8000-0000000000f1,fa140000-0000-4000-8000-0000000000c1,true');
SELECT pg_temp.expect('sans structure, une variante reste possible',
  pg_temp.ask('fa140000-0000-4000-8000-000000000002', $q$SELECT public.create_variant('fa140000-0000-4000-8000-0000000000f1', 'Fresque test du membre')->>'slug'$q$),
  'fresque-test-du-membre');
SELECT pg_temp.ask('fa140000-0000-4000-8000-000000000001', $q$SELECT public.create_variant('fa140000-0000-4000-8000-0000000000f1', 'Test fresco for farmers',
    p_language => 'en', p_publisher_guild_id => 'fa140000-0000-4000-8000-0000000000a1')::text$q$);
SELECT pg_temp.expect('une variante écrite en anglais garde la langue d''origine de l''original',
  (SELECT concat_ws(',', source_language, title_i18n->>'en', (title_i18n ? 'fr')::text)
   FROM public.methodologies WHERE title_i18n->>'en' = 'Test fresco for farmers'),
  'fr,Test fresco for farmers,false');

-- ─── Langue des propositions (20270118100000) ──────────────────────────────────────────────────────────────────────
SELECT pg_temp.ask('fa140000-0000-4000-8000-000000000002', $q$SELECT public.propose_methodologies('[{"title":"Flood mapping workshop","language":"en"}]')::text$q$);
SELECT pg_temp.expect('la langue des textes proposés est gardée pour la création',
  (SELECT payload->>'language' FROM public.assistant_proposals WHERE payload->>'title' = 'Flood mapping workshop'),
  'en');
UPDATE public.methodologies SET title_i18n = '{"fr":"Fresque test existante","en":"Existing test fresco"}'::jsonb
WHERE id = 'fa140000-0000-4000-8000-0000000000f1';
SELECT pg_temp.expect('une méthodologie existante est reconnue sous son nom traduit',
  pg_temp.ask('fa140000-0000-4000-8000-000000000002', $q$SELECT public.propose_methodologies('[{"title":"Existing test fresco"}]')#>>'{existing,0,slug}'$q$),
  'fresque-test-existante');

-- ─── Jamais publiée sans la personne, ni lue ou décidée par une autre ──────────────────────────────────────────────
INSERT INTO public.assistant_settings (user_id, auto_kinds, auto_internal)
VALUES ('fa140000-0000-4000-8000-000000000002', ARRAY['besoin', 'ressource', 'nouvelle', 'tache'], true);
SELECT pg_temp.expect('l''assistant ne la publie jamais tout seul',
  pg_temp.ask('fa140000-0000-4000-8000-000000000002', $q$WITH u AS (UPDATE public.assistant_proposals SET status = 'auto_applied'
    WHERE kind = 'methodologie' AND payload->>'title' = 'Atelier des crues' RETURNING id) SELECT count(*)::text FROM u$q$),
  '42501');
SELECT pg_temp.expect('une autre personne ne la lit pas',
  pg_temp.ask('fa140000-0000-4000-8000-000000000001', $q$SELECT count(*)::text FROM public.assistant_proposals
    WHERE user_id = 'fa140000-0000-4000-8000-000000000002'$q$),
  '0');
SELECT pg_temp.expect('la personne la marque créée après create_methodology',
  pg_temp.ask('fa140000-0000-4000-8000-000000000002', $q$WITH u AS (UPDATE public.assistant_proposals SET status = 'applied',
    applied_id = 'fa140000-0000-4000-8000-0000000000f1' WHERE kind = 'methodologie' AND payload->>'title' = 'Atelier des crues' RETURNING id)
    SELECT count(*)::text FROM u$q$),
  '1');
SELECT pg_temp.expect('une proposition traitée ne redevient pas à traiter',
  pg_temp.ask('fa140000-0000-4000-8000-000000000002', $q$WITH u AS (UPDATE public.assistant_proposals SET status = 'pending',
    applied_id = NULL, decided_at = NULL WHERE kind = 'methodologie' AND payload->>'title' = 'Atelier des crues' RETURNING id)
    SELECT count(*)::text FROM u$q$),
  '22023');

-- ─── Les autres propositions gardent leur cible ───────────────────────────────────────────────────────────────────
DO $$
BEGIN
  INSERT INTO public.assistant_proposals (user_id, kind, payload) VALUES ('fa140000-0000-4000-8000-000000000002', 'besoin', '{"title":"x"}');
  RAISE EXCEPTION 'ÉCHEC : un besoin sans cible a été accepté';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'OK : un besoin sans cible est refusé';
END $$;
DO $$
BEGIN
  INSERT INTO public.assistant_proposals (user_id, guild_id, kind, payload)
  VALUES ('fa140000-0000-4000-8000-000000000002', 'fa140000-0000-4000-8000-0000000000a1', 'methodologie', '{"title":"x"}');
  RAISE EXCEPTION 'ÉCHEC : une méthodologie rattachée à une guilde a été acceptée';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'OK : une méthodologie n''a pas de cible';
END $$;

ROLLBACK;
