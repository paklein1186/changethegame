-- Systèmes naturels détectés par localité (20270119745000, qui remplace la 740000 jamais appliquée, puis 750000 et 760000) :
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/natural_scans.sql
-- À lancer sur une base locale ou de préproduction. Transaction annulée à la fin : rien n'est écrit, aucun appel ne part.
-- S'arrête sur « ÉCHEC … ». Sur une base vide : natural_scans_stubs.sql, puis ces trois migrations, puis ce fichier.
BEGIN;
CREATE FUNCTION pg_temp.expect(p_label text, p_got text, p_want text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_got IS DISTINCT FROM p_want THEN RAISE EXCEPTION 'ÉCHEC : % (attendu %, obtenu %)', p_label, p_want, p_got; END IF;
  RAISE NOTICE 'OK : %', p_label;
END $$;
CREATE FUNCTION pg_temp.ask(p_role text, p_user text, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', p_role)::text, true);
  EXECUTE format('SET LOCAL ROLE %I', p_role);
  BEGIN EXECUTE q INTO v_out; EXCEPTION WHEN OTHERS THEN v_out := SQLSTATE; END;
  RESET ROLE; PERFORM set_config('request.jwt.claims', '', true);
  RETURN v_out;
END $$;
UPDATE public.territory_natural_scans SET status = 'done';  -- seules les localités du test sont en file
INSERT INTO auth.users (id, email, aud, role) VALUES ('fa000000-0000-4000-8000-000000000001', 'admin@naturel.test', 'authenticated', 'authenticated');
INSERT INTO public.user_roles (user_id, role) VALUES ('fa000000-0000-4000-8000-000000000001', 'admin');

-- File
INSERT INTO public.territories (id, name, level, latitude, longitude) VALUES
  ('fa000000-0000-4000-8000-0000000000a1', 'Ville A (naturel)', 'TOWN', 50.46, 4.86), ('fa000000-0000-4000-8000-0000000000a2', 'Ville B (naturel)', 'LOCALITY', 50.48, 5.09),
  ('fa000000-0000-4000-8000-0000000000a3', 'Région (naturel)', 'REGION', 50, 4), ('fa000000-0000-4000-8000-0000000000a4', 'Ville sans point (naturel)', 'TOWN', NULL, NULL);
SELECT pg_temp.expect('une localité créée entre en file, ni une région ni un lieu sans coordonnées',
  (SELECT string_agg(right(territory_id::text, 2), ',' ORDER BY territory_id) FROM public.territory_natural_scans WHERE territory_id::text LIKE 'fa000000%'), 'a1,a2');
UPDATE public.territories SET latitude = 50.1, longitude = 4.1 WHERE id = 'fa000000-0000-4000-8000-0000000000a4';
SELECT pg_temp.expect('elle y entre quand elle reçoit ses coordonnées', (SELECT status FROM public.territory_natural_scans WHERE territory_id = 'fa000000-0000-4000-8000-0000000000a4'), 'pending');
UPDATE public.territory_natural_scans SET attempts = 1 WHERE territory_id IN ('fa000000-0000-4000-8000-0000000000a1', 'fa000000-0000-4000-8000-0000000000a2');
SELECT pg_temp.expect('une localité jamais cherchée passe avant celles qu''on réessaie', (SELECT right(territory_id::text, 2) FROM public.claim_natural_scans(1)), 'a4');
UPDATE public.territory_natural_scans SET attempts = 0, next_try_at = now() WHERE territory_id::text LIKE 'fa000000%';
SELECT pg_temp.expect('trois localités prises', (SELECT count(*)::text FROM public.claim_natural_scans(8)), '3');
SELECT pg_temp.expect('une localité prise ne l''est pas deux fois', (SELECT count(*)::text FROM public.claim_natural_scans(8)), '0');
SELECT public.fail_natural_scan('fa000000-0000-4000-8000-0000000000a4', 'overpass: 504');
SELECT pg_temp.expect('une source muette laisse la localité en file', (SELECT status FROM public.territory_natural_scans WHERE territory_id = 'fa000000-0000-4000-8000-0000000000a4'), 'pending');
UPDATE public.territory_natural_scans SET attempts = 8 WHERE territory_id = 'fa000000-0000-4000-8000-0000000000a4';
SELECT public.fail_natural_scan('fa000000-0000-4000-8000-0000000000a4', 'overpass: 504');
SELECT pg_temp.expect('elle s''arrête après huit essais', (SELECT status FROM public.territory_natural_scans WHERE territory_id = 'fa000000-0000-4000-8000-0000000000a4'), 'failed');

-- Enregistrement
INSERT INTO public.territory_closure (ancestor_id, descendant_id, depth) VALUES
  ('fa000000-0000-4000-8000-0000000000a3', 'fa000000-0000-4000-8000-0000000000a1', 1), ('fa000000-0000-4000-8000-0000000000a3', 'fa000000-0000-4000-8000-0000000000a2', 1) ON CONFLICT DO NOTHING;
INSERT INTO public.natural_systems (id, name, description, source_url, is_deleted, wikidata_id) VALUES
  ('fa000000-0000-4000-8000-0000000000b1', 'Rivière écrite à la main', 'Texte de la personne', 'https://fr.wikipedia.org/wiki/Test_(rivi%C3%A8re)', false, NULL),
  ('fa000000-0000-4000-8000-0000000000b2', 'Supprimée', NULL, NULL, true, 'Q999999902');
CREATE FUNCTION pg_temp.sys(q text, n text, u text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('wikidata_id', q, 'name', n, 'system_type', 'river_watershed', 'description', 'Présentation', 'source_url', u, 'picture_url', NULL) $$;
SELECT pg_temp.expect('deux systèmes rattachés, le supprimé écarté', public.save_natural_scan('fa000000-0000-4000-8000-0000000000a1', jsonb_build_array(
  pg_temp.sys('Q999999901', 'Meuse (test)', 'https://fr.wikipedia.org/wiki/Meuse_test'), pg_temp.sys('Q999999902', 'Supprimée', 'https://fr.wikipedia.org/wiki/X'),
  pg_temp.sys('Q999999903', 'Autre nom', 'https://fr.wikipedia.org/wiki/Test_(rivi%C3%A8re)')))::text, '2');
SELECT public.save_natural_scan('fa000000-0000-4000-8000-0000000000a2', jsonb_build_array(pg_temp.sys('Q999999901', 'Meuse (test)', 'https://fr.wikipedia.org/wiki/Meuse_test')));
SELECT pg_temp.expect('la même rivière n''existe qu''une fois pour deux villes', (SELECT count(*)::text FROM public.natural_systems WHERE wikidata_id = 'Q999999901'), '1');
SELECT pg_temp.expect('elle est rattachée aux deux villes et à leur région', (SELECT string_agg(right(l.linked_id::text, 2) || ':' || l.linked_via, ',' ORDER BY l.linked_id)
  FROM public.natural_system_links l JOIN public.natural_systems n ON n.id = l.natural_system_id WHERE n.wikidata_id = 'Q999999901'), 'a1:detected,a2:detected,a3:territory_hierarchy');
SELECT pg_temp.expect('une fiche existante est reconnue par son article, son texte gardé', (SELECT name || '|' || description || '|' || wikidata_id FROM public.natural_systems
  WHERE id = 'fa000000-0000-4000-8000-0000000000b1'), 'Rivière écrite à la main|Texte de la personne|Q999999903');
SELECT pg_temp.expect('la localité est notée faite', (SELECT status || found FROM public.territory_natural_scans WHERE territory_id = 'fa000000-0000-4000-8000-0000000000a1'), 'done2');

SELECT pg_temp.expect('aucun indice de santé inventé', (SELECT coalesce(health_index::text, 'vide') FROM public.natural_systems WHERE wikidata_id = 'Q999999901'), 'vide');

-- Systèmes sans identité Wikidata (bois de l'IGN, arbres remarquables)
CREATE FUNCTION pg_temp.wood(ids text[], n text, k text DEFAULT 'ecosystem', q text DEFAULT NULL) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('ids', to_jsonb(ids), 'wikidata_id', q, 'name', n, 'kingdom', k, 'system_type', CASE k WHEN 'plants' THEN 'other' ELSE 'forest_woodland' END, 'description', NULL, 'source_url', 'https://geoportail.wallonie.be', 'picture_url', NULL) $$;
INSERT INTO public.natural_systems (id, name, is_deleted) VALUES ('fa000000-0000-4000-8000-0000000000b3', 'Bois supprimé', true);
INSERT INTO public.natural_system_ids VALUES ('ign:TESTDEL', 'fa000000-0000-4000-8000-0000000000b3');
SELECT pg_temp.expect('deux bois de même nom restent deux bois, le supprimé écarté', public.save_natural_scan('fa000000-0000-4000-8000-0000000000a1', jsonb_build_array(
  pg_temp.wood('{ign:TEST1}', 'Petit Bois (test)'), pg_temp.wood('{ign:TEST2}', 'Petit Bois (test)'), pg_temp.wood('{ign:TESTDEL}', 'Bois supprimé'), pg_temp.wood('{ign:TEST3}', 'Chêne (test)', 'plants')))::text, '3');
SELECT pg_temp.expect('deux fiches « Petit Bois »', (SELECT count(*)::text FROM public.natural_systems WHERE name = 'Petit Bois (test)'), '2');
SELECT public.save_natural_scan('fa000000-0000-4000-8000-0000000000a2', jsonb_build_array(pg_temp.wood('{ign:TEST1,inpn:TEST}', 'Petit Bois (test)', 'ecosystem', 'Q999999904')), 'overpass: 504');
SELECT pg_temp.expect('le bois est reconnu depuis l''autre ville et gagne ses nouveaux identifiants', (SELECT n.wikidata_id || ':' || count(DISTINCT i.external_id) || ':' || count(DISTINCT l.linked_id)
  FROM public.natural_systems n JOIN public.natural_system_ids i ON i.natural_system_id = n.id JOIN public.natural_system_links l ON l.natural_system_id = n.id
  WHERE n.id = (SELECT natural_system_id FROM public.natural_system_ids WHERE external_id = 'ign:TEST1') GROUP BY n.wikidata_id), 'Q999999904:3:3');
SELECT pg_temp.expect('une source muette : le trouvé est gardé, la localité reste en file', (SELECT status || found || last_error FROM public.territory_natural_scans WHERE territory_id = 'fa000000-0000-4000-8000-0000000000a2'), 'pending1overpass: 504');
SELECT pg_temp.expect('un visiteur lit la région groupée par type, avec les totaux', pg_temp.ask('anon', NULL, $q$SELECT string_agg(DISTINCT group_key || group_total, ',' ORDER BY group_key || group_total)
  FROM public.territory_natural_systems('fa000000-0000-4000-8000-0000000000a3', NULL, 1)$q$), 'forest_woodland2,plants2,river_watershed1');
SELECT pg_temp.expect('un groupe se lit en entier', pg_temp.ask('anon', NULL, $q$SELECT count(*)::text FROM public.territory_natural_systems('fa000000-0000-4000-8000-0000000000a3', 'forest_woodland', 300)$q$), '2');
SELECT pg_temp.expect('un compte ne lit pas les identifiants', pg_temp.ask('authenticated', 'fa000000-0000-4000-8000-000000000002', $q$SELECT count(*)::text FROM public.natural_system_ids$q$), '42501');

-- Droits
SELECT pg_temp.expect('un compte ne peut pas enregistrer', pg_temp.ask('authenticated', 'fa000000-0000-4000-8000-000000000002', $q$SELECT public.save_natural_scan('fa000000-0000-4000-8000-0000000000a1', '[]')::text$q$), '42501');
SELECT pg_temp.expect('un compte ne lit pas la file', pg_temp.ask('authenticated', 'fa000000-0000-4000-8000-000000000002', $q$SELECT count(*)::text FROM public.territory_natural_scans$q$), '0');
SELECT pg_temp.expect('un membre ne retire pas un lien détecté', pg_temp.ask('authenticated', 'fa000000-0000-4000-8000-000000000002', $q$WITH d AS (DELETE FROM public.natural_system_links WHERE linked_id = 'fa000000-0000-4000-8000-0000000000a2' AND linked_via = 'detected' RETURNING 1) SELECT count(*)::text FROM d$q$), '0');
SELECT pg_temp.expect('un admin le retire', pg_temp.ask('authenticated', 'fa000000-0000-4000-8000-000000000001', $q$WITH d AS (DELETE FROM public.natural_system_links WHERE linked_id = 'fa000000-0000-4000-8000-0000000000a2' AND linked_via = 'detected' RETURNING 1) SELECT count(*)::text FROM d$q$), '2');
ROLLBACK;
