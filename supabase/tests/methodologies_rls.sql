-- Méthodologies (20270117230000_methodologies.sql) : lecture publique, écritures par fonctions seulement.
-- Deux langues et import (20270118100000_methodology_translations.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/methodologies_rls.sql
-- Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
-- s1 gardienne de l'original, p2 praticien, v3 crée une variante, a4 admin de la guilde éditrice, x5 sans lien.
INSERT INTO auth.users (id, email, aud, role) VALUES
  ('f9a00000-0000-4000-8000-000000000001', 's1@methodo.test', 'authenticated', 'authenticated'),
  ('f9a00000-0000-4000-8000-000000000002', 'p2@methodo.test', 'authenticated', 'authenticated'),
  ('f9a00000-0000-4000-8000-000000000003', 'v3@methodo.test', 'authenticated', 'authenticated'),
  ('f9a00000-0000-4000-8000-000000000004', 'a4@methodo.test', 'authenticated', 'authenticated'),
  ('f9a00000-0000-4000-8000-000000000005', 'x5@methodo.test', 'authenticated', 'authenticated');
INSERT INTO public.profiles (user_id, name) VALUES
  ('f9a00000-0000-4000-8000-000000000001', 'Sami'), ('f9a00000-0000-4000-8000-000000000002', 'Paula'),
  ('f9a00000-0000-4000-8000-000000000003', 'Vera'), ('f9a00000-0000-4000-8000-000000000004', 'Alix'),
  ('f9a00000-0000-4000-8000-000000000005', 'Xavier')
-- La création d'un compte crée déjà son profil (sans nom) : on y écrit le nom.
ON CONFLICT (user_id) DO UPDATE SET name = EXCLUDED.name;
INSERT INTO public.guilds (id, name, type, created_by_user_id)
VALUES ('f9a00000-0000-4000-8000-0000000000a1', 'Agora test', 'NETWORK', 'f9a00000-0000-4000-8000-000000000004');
INSERT INTO public.guild_members (guild_id, user_id, role) VALUES
  ('f9a00000-0000-4000-8000-0000000000a1', 'f9a00000-0000-4000-8000-000000000004', 'ADMIN'),
  ('f9a00000-0000-4000-8000-0000000000a1', 'f9a00000-0000-4000-8000-000000000001', 'MEMBER'),
  ('f9a00000-0000-4000-8000-0000000000a1', 'f9a00000-0000-4000-8000-000000000002', 'MEMBER')
ON CONFLICT DO NOTHING;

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
  EXCEPTION WHEN OTHERS THEN v_out := coalesce(nullif(SQLERRM, ''), SQLSTATE);
    IF SQLSTATE = '42501' AND v_out NOT LIKE 'methodology_%' THEN v_out := '42501'; END IF;
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  -- Une fonction sans valeur de retour (void) rend '' : on le lit « ok ».
  RETURN CASE WHEN v_out = '' THEN 'ok' ELSE v_out END;
END $$;
CREATE FUNCTION pg_temp.expect(p_label text, p_got text, p_want text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_got IS DISTINCT FROM p_want THEN RAISE EXCEPTION 'ÉCHEC : % (attendu %, obtenu %)', p_label, p_want, p_got; END IF;
  RAISE NOTICE 'OK : %', p_label;
END $$;

-- ─── Création ─────────────────────────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.expect('un visiteur ne crée pas',
  pg_temp.ask(NULL, $q$SELECT public.create_methodology('Fresque test')::text$q$), '42501');
SELECT pg_temp.expect('publier au nom d''une guilde : ses admins seulement',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000001',
    $q$SELECT public.create_methodology('Fresque test', p_publisher_guild_id => 'f9a00000-0000-4000-8000-0000000000a1')::text$q$),
  'methodology_publisher_forbidden');
SELECT pg_temp.expect('un gardien hors de la structure éditrice est refusé',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000004',
    $q$SELECT public.create_methodology('Fresque test', p_publisher_guild_id => 'f9a00000-0000-4000-8000-0000000000a1',
       p_steward_ids => ARRAY['f9a00000-0000-4000-8000-000000000005']::uuid[])::text$q$),
  'methodology_steward_not_member');
SELECT pg_temp.expect('une facette inconnue est refusée',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000004',
    $q$SELECT public.create_methodology('Fresque test', p_facets => '[{"kind":"hazard","code":"meteorite"}]')::text$q$),
  'methodology_unknown_facet');
SELECT pg_temp.expect('une image générée est refusée',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000004',
    $q$SELECT public.create_methodology('Fresque test', p_cover_image_url => 'https://api.dicebear.com/x.svg')::text$q$),
  'methodology_cover_invalid');
SELECT pg_temp.expect('l''admin de la guilde publie, avec une membre comme gardienne',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000004',
    $q$SELECT public.create_methodology('Fresque des inondations', 'Un atelier', 'Description longue',
       p_facets => '[{"kind":"hazard","code":"inondation"},{"kind":"scale","code":"collectif"}]',
       p_audiences => ARRAY['Élus', 'élus', 'Habitants'],
       p_publisher_guild_id => 'f9a00000-0000-4000-8000-0000000000a1',
       p_steward_ids => ARRAY['f9a00000-0000-4000-8000-000000000001']::uuid[])->>'slug'$q$),
  'fresque-des-inondations');

CREATE TEMP TABLE ids AS SELECT id AS m FROM public.methodologies WHERE slug = 'fresque-des-inondations';
GRANT SELECT ON ids TO anon, authenticated;

SELECT pg_temp.expect('version 1 écrite, public dédoublonné',
  (SELECT current_version || ':' || array_to_string(audiences, ',') FROM public.methodologies WHERE id = (SELECT m FROM ids)),
  '1:Élus,Habitants');
SELECT pg_temp.expect('deux gardien·nes, la membre prévenue',
  (SELECT count(*)::text || ':' || (SELECT count(*) FROM public.notifications
     WHERE user_id = 'f9a00000-0000-4000-8000-000000000001' AND type = 'METHODOLOGY_STEWARD_ADDED')
   FROM public.methodology_stewards WHERE methodology_id = (SELECT m FROM ids)), '2:1');
SELECT pg_temp.expect('un visiteur lit la fiche et ses facettes',
  pg_temp.ask(NULL, $q$SELECT (SELECT count(*) FROM public.methodologies WHERE slug = 'fresque-des-inondations')
    || ':' || (SELECT count(*) FROM public.methodology_facet_values WHERE methodology_id = (SELECT m FROM ids))$q$), '1:2');
SELECT pg_temp.expect('aucune écriture directe',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000001',
    $q$UPDATE public.methodologies SET title = 'Pirate' WHERE id = (SELECT m FROM ids) RETURNING title$q$), '42501');
SELECT pg_temp.expect('aucun ajout direct de gardien',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000005',
    $q$INSERT INTO public.methodology_stewards (methodology_id, user_id)
       SELECT m, 'f9a00000-0000-4000-8000-000000000005' FROM ids RETURNING user_id::text$q$), '42501');

-- ─── Modification versionnée ──────────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.expect('une personne sans lien ne modifie pas',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000005',
    $q$SELECT public.update_methodology((SELECT m FROM ids), 1, 'Pirate')::text$q$), 'methodology_forbidden');
SELECT pg_temp.expect('la gardienne modifie : version 2',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000001',
    $q$SELECT public.update_methodology((SELECT m FROM ids), 1, 'Fresque des inondations', 'Un atelier de 3 h',
       'Description', p_facets => '[{"kind":"hazard","code":"inondation"}]')::text$q$), '2');
SELECT pg_temp.expect('une version périmée est refusée',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000001',
    $q$SELECT public.update_methodology((SELECT m FROM ids), 1, 'Autre titre')::text$q$), 'methodology_version_conflict');
SELECT pg_temp.expect('l''historique garde les deux versions et suit les facettes',
  (SELECT string_agg(version || '=' || jsonb_array_length(facets), ',' ORDER BY version)
   FROM public.methodology_versions WHERE methodology_id = (SELECT m FROM ids))
  || ':' || (SELECT count(*) FROM public.methodology_facet_values WHERE methodology_id = (SELECT m FROM ids)), '1=2,2=1:1');
DO $$ BEGIN
  UPDATE public.methodology_versions SET title = 'réécrit' WHERE methodology_id = (SELECT m FROM ids);
  RAISE EXCEPTION 'ÉCHEC : une version a été réécrite';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'OK : versions en ajout seul';
END $$;

-- ─── Deux langues (20270118100000_methodology_translations.sql) ──────────────────────────────────────────────────
-- Écrire une langue la confirme ; modifier une langue qui existait signale l'autre « traduction à revoir ».
-- as_server : la requête telle que le serveur (postgres de Lovable, clé service) la lance ; relue par un EXECUTE à part,
-- elle voit ce que l'appel précédent de la même instruction vient d'écrire.
CREATE FUNCTION pg_temp.as_server(q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  EXECUTE q INTO v_out;
  RETURN v_out;
EXCEPTION WHEN OTHERS THEN RETURN SQLERRM;
END $$;
SELECT pg_temp.expect('une langue absente laissée vide n''est pas écrite : seul le reste change',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000001',
    $q$SELECT public.update_methodology((SELECT m FROM ids), 2, '', p_facets => '[{"kind":"hazard","code":"inondation"}]',
       p_language => 'en')::text$q$)
  || ':' || pg_temp.as_server($q$SELECT title || ':' || (title_i18n ? 'en')::text FROM public.methodologies
             WHERE id = (SELECT m FROM ids)$q$),
  '3:Fresque des inondations:false');
SELECT pg_temp.expect('la gardienne écrit l''anglais : une première traduction ne signale rien',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000001',
    $q$SELECT public.update_methodology((SELECT m FROM ids), 3, 'Flood fresco', 'A 3-hour workshop', 'Steps',
       p_facets => '[{"kind":"hazard","code":"inondation"}]', p_language => 'en')::text$q$)
  || ':' || pg_temp.as_server($q$SELECT title || '|' || (title_i18n->>'en') || '|' || array_to_string(translation_review, ',')
             FROM public.methodologies WHERE id = (SELECT m FROM ids)$q$),
  '4:Fresque des inondations|Flood fresco|');
SELECT pg_temp.expect('modifier le français signale l''anglais (traduction à revoir), toujours lisible',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000001',
    $q$SELECT public.update_methodology((SELECT m FROM ids), 4, 'Fresque des inondations', 'Un atelier de 3 h',
       'Description revue', p_facets => '[{"kind":"hazard","code":"inondation"}]', p_language => 'fr')::text$q$)
  || ':' || pg_temp.as_server($q$SELECT description || '|' || array_to_string(translation_review, ',')
             FROM public.methodologies WHERE id = (SELECT m FROM ids)$q$)
  || ':' || pg_temp.ask(NULL, $q$SELECT title_i18n->>'en' FROM public.methodologies WHERE id = (SELECT m FROM ids)$q$),
  '5:Description revue|en:Flood fresco');
SELECT pg_temp.expect('enregistrer l''anglais le confirme, sans signaler le français',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000001',
    $q$SELECT public.update_methodology((SELECT m FROM ids), 5, 'Flood fresco', 'A 3-hour workshop', 'Steps',
       p_facets => '[{"kind":"hazard","code":"inondation"}]', p_language => 'en')::text$q$)
  || ':' || pg_temp.as_server($q$SELECT cardinality(translation_review)::text FROM public.methodologies
             WHERE id = (SELECT m FROM ids)$q$),
  '6:0');
SELECT pg_temp.expect('l''historique garde ce qui a été traduit et ce qui était à revoir',
  (SELECT language || ':' || (title_i18n->>'en') FROM public.methodology_versions
   WHERE methodology_id = (SELECT m FROM ids) AND version = 4)
  || ':' || (SELECT array_to_string(translation_review, ',') FROM public.methodology_versions
   WHERE methodology_id = (SELECT m FROM ids) AND version = 5), 'en:Flood fresco:en');
SELECT pg_temp.expect('une langue inconnue est refusée',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000001',
    $q$SELECT public.update_methodology((SELECT m FROM ids), 6, 'Hochwasser', p_language => 'de')::text$q$),
  'methodology_language_invalid');
SELECT pg_temp.expect('on ne vide pas le titre d''une langue qui existe',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000001',
    $q$SELECT public.update_methodology((SELECT m FROM ids), 6, '', p_language => 'en')::text$q$),
  'methodology_title_invalid');

-- Import : postgres de Lovable ou clé service seulement, avec p_user explicite.
SELECT pg_temp.expect('un visiteur n''importe pas',
  pg_temp.ask(NULL, $q$SELECT public.import_methodology_card('f9a00000-0000-4000-8000-000000000002', 'en',
    '{"en": "Climate collage"}')::text$q$), '42501');
SELECT pg_temp.expect('un compte n''importe pas, même en son nom',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000002',
    $q$SELECT public.import_methodology_card('f9a00000-0000-4000-8000-000000000002', 'en',
    '{"en": "Climate collage"}')::text$q$), '42501');
SELECT pg_temp.expect('l''import écrit les deux langues d''un coup, au nom de p2',
  pg_temp.as_server($q$SELECT public.import_methodology_card('f9a00000-0000-4000-8000-000000000002', 'en',
    '{"en": "Climate collage", "fr": "Fresque du climat"}',
    '{"en": "Understand climate science", "fr": "Comprendre le climat"}',
    p_facets => '[{"kind":"hazard","code":"canicule"}]')->>'slug'$q$), 'climate-collage');
SELECT pg_temp.expect('fiche importée : langue d''origine, deux langues, rien à revoir, version « both », p2 gardien',
  (SELECT source_language || ':' || title || ':' || (title_i18n->>'fr') || ':' || (summary_i18n->>'fr') || ':'
     || cardinality(translation_review) || ':'
     || (SELECT language FROM public.methodology_versions v WHERE v.methodology_id = x.id AND v.version = 1) || ':'
     || (SELECT count(*) FROM public.methodology_stewards s WHERE s.methodology_id = x.id
         AND s.user_id = 'f9a00000-0000-4000-8000-000000000002')
   FROM public.methodologies x WHERE slug = 'climate-collage'),
  'en:Climate collage:Fresque du climat:Comprendre le climat:0:both:1');
SELECT pg_temp.expect('un import qui ne change que l''anglais signale le français',
  pg_temp.as_server($q$SELECT public.import_methodology_card('f9a00000-0000-4000-8000-000000000002', 'en',
    '{"en": "Climate collage workshop"}', p_methodology_id => (SELECT id FROM public.methodologies WHERE slug = 'climate-collage'))->>'version'$q$)
  || ':' || pg_temp.as_server($q$SELECT array_to_string(translation_review, ',') || '|' || (title_i18n->>'fr')
             FROM public.methodologies WHERE slug = 'climate-collage'$q$),
  '2:fr|Fresque du climat');
SELECT pg_temp.expect('l''import refuse une personne sans compte',
  pg_temp.as_server($q$SELECT public.import_methodology_card('f9a00000-0000-4000-8000-000000000099', 'en',
    '{"en": "Climate collage"}')::text$q$), 'methodology_unknown_user');
SELECT pg_temp.expect('l''import exige un titre dans la langue d''origine',
  pg_temp.as_server($q$SELECT public.import_methodology_card('f9a00000-0000-4000-8000-000000000002', 'fr',
    '{"en": "Only English"}')::text$q$), 'methodology_language_invalid');
SELECT pg_temp.expect('l''import refuse un résumé dans une langue sans titre',
  pg_temp.as_server($q$SELECT public.import_methodology_card('f9a00000-0000-4000-8000-000000000002', 'en',
    '{"en": "Climate collage"}', '{"fr": "Résumé orphelin"}')::text$q$), 'methodology_language_invalid');

-- ─── Praticien·nes ────────────────────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.expect('p2 déclare pratiquer',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000002',
    $q$SELECT (public.declare_practice((SELECT m FROM ids), 'Animé 5 fois') IS NOT NULL)::text$q$), 'true');
SELECT pg_temp.expect('les deux gardien·nes sont prévenu·es une fois',
  (SELECT count(*)::text FROM public.notifications WHERE type = 'METHODOLOGY_PRACTICE_DECLARED'
     AND sender_user_id = 'f9a00000-0000-4000-8000-000000000002'), '2');
SELECT pg_temp.expect('redéclarer met la note à jour sans prévenir à nouveau',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000002',
    $q$SELECT (public.declare_practice((SELECT m FROM ids), 'Animé 6 fois') IS NOT NULL)::text$q$)
  || ':' || (SELECT count(*) FROM public.notifications WHERE type = 'METHODOLOGY_PRACTICE_DECLARED'
     AND sender_user_id = 'f9a00000-0000-4000-8000-000000000002'), 'true:2');
SELECT pg_temp.expect('seul·e un·e gardien·ne reconnaît',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000005',
    $q$SELECT public.recognise_practitioner((SELECT m FROM ids), 'f9a00000-0000-4000-8000-000000000002')::text$q$),
  'methodology_forbidden');
SELECT pg_temp.expect('pas de reconnaissance sans déclaration',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000001',
    $q$SELECT public.recognise_practitioner((SELECT m FROM ids), 'f9a00000-0000-4000-8000-000000000005')::text$q$),
  'methodology_not_declared');
SELECT pg_temp.expect('la gardienne reconnaît p2, qui est prévenu',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000001',
    $q$SELECT coalesce(public.recognise_practitioner((SELECT m FROM ids), 'f9a00000-0000-4000-8000-000000000002')::text, 'ok')$q$)
  -- Relu par ask : une sous-requête de la même instruction ne verrait pas ce que l'appel vient d'écrire.
  || ':' || pg_temp.ask('f9a00000-0000-4000-8000-000000000002',
    $q$SELECT status FROM public.methodology_practitioners WHERE user_id = 'f9a00000-0000-4000-8000-000000000002'$q$)
  || ':' || pg_temp.ask('f9a00000-0000-4000-8000-000000000002',
    $q$SELECT count(*)::text FROM public.notifications WHERE user_id = 'f9a00000-0000-4000-8000-000000000002'
     AND type = 'METHODOLOGY_PRACTICE_RECOGNISED'$q$), 'ok:recognised:1');
SELECT pg_temp.expect('on ne se reconnaît pas soi-même',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000001',
    $q$SELECT coalesce(public.declare_practice((SELECT m FROM ids))::text, '')
       || public.recognise_practitioner((SELECT m FROM ids), 'f9a00000-0000-4000-8000-000000000001')::text$q$),
  'methodology_self_recognition');

-- Affichage sur les pages des structures : seulement avec l'accord de la personne.
SELECT pg_temp.expect('sans accord, la page de la guilde ne montre rien',
  pg_temp.ask(NULL, $q$SELECT count(*)::text FROM public.entity_member_methodologies('GUILD', 'f9a00000-0000-4000-8000-0000000000a1')$q$), '0');
SELECT pg_temp.expect('personne d''autre ne change l''accord de p2',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000005',
    $q$SELECT public.set_practice_visibility((SELECT m FROM ids), true)::text$q$), 'methodology_not_declared');
SELECT pg_temp.expect('avec l''accord de p2, un visiteur voit sa pratique reconnue',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000002',
    $q$SELECT coalesce(public.set_practice_visibility((SELECT m FROM ids), true)::text, 'ok')$q$)
  || ':' || pg_temp.ask(NULL, $q$SELECT string_agg(name || '=' || status, ',')
     FROM public.entity_member_methodologies('GUILD', 'f9a00000-0000-4000-8000-0000000000a1')$q$), 'ok:Paula=recognised');
UPDATE public.guilds SET join_policy = 'INVITE_ONLY' WHERE id = 'f9a00000-0000-4000-8000-0000000000a1';
SELECT pg_temp.expect('guilde sur invitation : rien pour un visiteur',
  pg_temp.ask(NULL, $q$SELECT count(*)::text FROM public.entity_member_methodologies('GUILD', 'f9a00000-0000-4000-8000-0000000000a1')$q$), '0');

-- ─── Structures qui l'utilisent ───────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.expect('un membre ne déclare pas pour sa guilde',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000002',
    $q$SELECT public.declare_entity_use((SELECT m FROM ids), 'GUILD', 'f9a00000-0000-4000-8000-0000000000a1')::text$q$),
  'methodology_forbidden');
SELECT pg_temp.expect('l''admin déclare « nous utilisons »',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000004',
    $q$SELECT coalesce(public.declare_entity_use((SELECT m FROM ids), 'GUILD', 'f9a00000-0000-4000-8000-0000000000a1')::text, 'ok')$q$)
  || ':' || pg_temp.ask(NULL, $q$SELECT count(*)::text FROM public.methodology_entity_uses WHERE methodology_id = (SELECT m FROM ids)$q$),
  'ok:1');

-- ─── Gardien·nes ──────────────────────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.expect('une personne sans lien ne nomme pas de gardien',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000005',
    $q$SELECT public.set_methodology_steward((SELECT m FROM ids), 'f9a00000-0000-4000-8000-000000000005', true)::text$q$),
  'methodology_forbidden');
SELECT pg_temp.expect('l''admin retire la gardienne s1 (il en reste une)',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000004',
    $q$SELECT coalesce(public.set_methodology_steward((SELECT m FROM ids), 'f9a00000-0000-4000-8000-000000000001', false)::text, 'ok')$q$),
  'ok');
SELECT pg_temp.expect('jamais moins d''un·e gardien·ne',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000004',
    $q$SELECT public.set_methodology_steward((SELECT m FROM ids), 'f9a00000-0000-4000-8000-000000000004', false)::text$q$),
  'methodology_last_steward');

-- ─── Variantes ────────────────────────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.expect('v3 crée une variante, fille de l''original',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000003',
    $q$SELECT public.create_variant((SELECT m FROM ids), 'Fresque des inondations — version rurale')->>'slug'$q$),
  'fresque-des-inondations-version-rurale');
INSERT INTO ids SELECT id FROM public.methodologies WHERE slug = 'fresque-des-inondations-version-rurale';
SELECT pg_temp.expect('la variante reprend la fiche et commence à la version 1',
  (SELECT (parent_id = (SELECT min(m::text)::uuid FROM ids WHERE m <> v.id))::text || ':' || current_version || ':' || coalesce(summary, '')
   FROM public.methodologies v WHERE slug = 'fresque-des-inondations-version-rurale'), 'true:1:Un atelier de 3 h');
SELECT pg_temp.expect('la variante garde les deux langues de l''original, mais pas son titre anglais',
  (SELECT (title_i18n ? 'en')::text || ':' || (summary_i18n->>'en') || ':' || source_language
   FROM public.methodologies WHERE slug = 'fresque-des-inondations-version-rurale'), 'false:A 3-hour workshop:fr');
SELECT pg_temp.expect('les gardien·nes de l''original ne modifient pas la variante',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000004',
    $q$SELECT public.update_methodology((SELECT id FROM public.methodologies WHERE slug = 'fresque-des-inondations-version-rurale'),
       1, 'Pirate')::text$q$), 'methodology_forbidden');
SELECT pg_temp.expect('la licence d''une variante ne change pas',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000003',
    $q$SELECT public.update_methodology((SELECT id FROM public.methodologies WHERE slug = 'fresque-des-inondations-version-rurale'),
       1, 'Fresque rurale', p_license => 'Tous droits réservés')::text$q$), 'methodology_license_locked');
SELECT pg_temp.expect('seul·e sa créatrice ou son créateur détache la variante',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000004',
    $q$SELECT public.detach_variant((SELECT id FROM public.methodologies WHERE slug = 'fresque-des-inondations-version-rurale'))::text$q$),
  'methodology_forbidden');
SELECT pg_temp.expect('v3 détache : la filiation reste',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000003',
    $q$SELECT coalesce(public.detach_variant((SELECT id FROM public.methodologies WHERE slug = 'fresque-des-inondations-version-rurale'))::text, 'ok')$q$)
  || ':' || pg_temp.ask(NULL, $q$SELECT (parent_id IS NULL AND detached_from_id IS NOT NULL)::text FROM public.methodologies
             WHERE slug = 'fresque-des-inondations-version-rurale'$q$), 'ok:true');

-- ─── Documents ────────────────────────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.expect('une personne sans lien n''ajoute pas de document',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000005',
    $q$SELECT public.add_methodology_document((SELECT m FROM ids LIMIT 1), 'link', 'Guide', p_url => 'https://exemple.org/guide')::text$q$),
  'methodology_forbidden');
SELECT pg_temp.expect('un fichier hors du dossier de la méthodologie est refusé',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000004',
    $q$SELECT public.add_methodology_document((SELECT id FROM public.methodologies WHERE slug = 'fresque-des-inondations'),
       'file', 'Guide', p_storage_path => 'autre/guide.pdf')::text$q$), 'methodology_document_invalid');
SELECT pg_temp.expect('le gardien ajoute un lien avec sa copie, lisible par un visiteur',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000004',
    $q$SELECT (public.add_methodology_document((SELECT id FROM public.methodologies WHERE slug = 'fresque-des-inondations'),
       'link', 'Guide d''animation', p_url => 'https://exemple.org/guide', p_excerpt => 'Extrait court') IS NOT NULL)::text$q$)
  || ':' || pg_temp.ask(NULL, $q$SELECT license FROM public.methodology_documents WHERE title = 'Guide d''animation'$q$),
  'true:CC BY-SA 4.0');

-- ─── Retrait et conversion ────────────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.expect('seuls les admins de la plateforme convertissent les quêtes',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000004', $q$SELECT count(*)::text FROM public.convert_methodology_quests()$q$),
  '42501');
SELECT pg_temp.expect('un gardien ne retire pas l''original',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000004',
    $q$SELECT public.set_methodology_deleted((SELECT id FROM public.methodologies WHERE slug = 'fresque-des-inondations'), true)::text$q$),
  'methodology_forbidden');
INSERT INTO public.user_roles (user_id, role) VALUES ('f9a00000-0000-4000-8000-000000000005', 'admin') ON CONFLICT DO NOTHING;
INSERT INTO public.quests (id, title, description, quest_nature, created_by_user_id)
VALUES ('f9a00000-0000-4000-8000-0000000000b1', 'Quête méthodologie test', 'Pas à pas', 'METHODOLOGY',
        'f9a00000-0000-4000-8000-000000000002');
SELECT pg_temp.expect('un admin de la plateforme convertit, une seule fois',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000005',
    $q$SELECT string_agg(result, ',') FROM public.convert_methodology_quests() WHERE quest_id = 'f9a00000-0000-4000-8000-0000000000b1'$q$)
  || ':' || pg_temp.ask('f9a00000-0000-4000-8000-000000000005',
    $q$SELECT string_agg(result, ',') FROM public.convert_methodology_quests() WHERE quest_id = 'f9a00000-0000-4000-8000-0000000000b1'$q$),
  (SELECT CASE WHEN public.quest_effective_access('f9a00000-0000-4000-8000-0000000000b1')->>'mode' = 'public'
               THEN 'converted:already_converted' ELSE 'skipped_not_public:skipped_not_public' END));
SELECT pg_temp.expect('une quête convertie quitte la liste de Formations',
  pg_temp.ask(NULL, $q$SELECT count(*)::text FROM public.methodology_quests(200) WHERE id = 'f9a00000-0000-4000-8000-0000000000b1'
     AND public.methodology_quest_converted(id)$q$), '0');
SELECT pg_temp.expect('l''admin retire l''original : un visiteur ne le lit plus',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000005',
    $q$SELECT coalesce(public.set_methodology_deleted((SELECT id FROM public.methodologies WHERE slug = 'fresque-des-inondations'), true)::text, 'ok')$q$)
  || ':' || pg_temp.ask(NULL, $q$SELECT count(*)::text FROM public.methodologies WHERE slug = 'fresque-des-inondations'$q$)
  || ':' || pg_temp.ask(NULL, $q$SELECT count(*)::text FROM public.methodology_documents WHERE title = 'Guide d''animation'$q$),
  'ok:0:0');

SELECT 'Tous les contrôles des méthodologies sont passés' AS resultat;
ROLLBACK;
