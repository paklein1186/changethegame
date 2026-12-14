-- Suggestions aux responsables d'une fiche, origine IA et confirmation des guildes intégrées
-- (20270117170000_integration_suggestions_confirmation.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/integration_suggestions_rls.sql
-- À lancer sur une base locale ou de préproduction. Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
-- 1 Alice, admin des guildes, a intégré la guilde g2 · 2 Bruno, membre des guildes · 3 Chloé, extérieure
-- 4 David, admin de l'organisation · 5 Emma, responsable des quêtes
INSERT INTO auth.users (id, email, aud, role)
SELECT ('f9700000-0000-4000-8000-00000000000' || n)::uuid, 'p' || n || '@suggestions.test', 'authenticated', 'authenticated' FROM generate_series(1, 5) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, (ARRAY['Alice','Bruno','Chloé','David','Emma'])[substr(u.email, 2, 1)::int]
FROM auth.users u WHERE u.email LIKE '%@suggestions.test'
ON CONFLICT (user_id) DO UPDATE SET name = EXCLUDED.name;

CREATE FUNCTION pg_temp.u(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('f9700000-0000-4000-8000-00000000000' || n)::uuid $$;
CREATE FUNCTION pg_temp.e(k text) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('f9700000-0000-4000-8000-0000000000' || k)::uuid $$;

-- g1 guilde ordinaire, g2 guilde intégrée par Alice ; c1 organisation de David, c2 organisation intégrée par Alice,
-- c3 fiche d'acteur sans gestionnaire ; q1 quête publique d'Emma, q2 quête cachée d'Emma ; q3 (publique) et
-- q4 (cachée) créées par le dossier d'Alice.
INSERT INTO public.guilds (id, name, description, created_by_user_id)
VALUES (pg_temp.e('a1'), 'Guilde de test (suggestions)', 'Avant', pg_temp.u(1)),
  (pg_temp.e('a2'), 'Réseau intégré (suggestions)', NULL, pg_temp.u(1));
INSERT INTO public.guild_members (guild_id, user_id, role)
VALUES (pg_temp.e('a1'), pg_temp.u(1), 'ADMIN'), (pg_temp.e('a1'), pg_temp.u(2), 'MEMBER'),
  (pg_temp.e('a2'), pg_temp.u(1), 'ADMIN'), (pg_temp.e('a2'), pg_temp.u(2), 'MEMBER')
ON CONFLICT DO NOTHING;
INSERT INTO public.companies (id, name) VALUES (pg_temp.e('b1'), 'Organisation de test (suggestions)'),
  (pg_temp.e('b2'), 'Organisation intégrée (suggestions)'), (pg_temp.e('b3'), 'Acteur sans gestionnaire (suggestions)');
INSERT INTO public.company_members (company_id, user_id, role)
VALUES (pg_temp.e('b1'), pg_temp.u(4), 'ADMIN'), (pg_temp.e('b2'), pg_temp.u(1), 'ADMIN');
INSERT INTO public.quests (id, title, created_by_user_id, access_mode)
VALUES (pg_temp.e('c1'), 'Quête ouverte (suggestions)', pg_temp.u(5), 'public'),
  (pg_temp.e('c2'), 'Quête cachée (suggestions)', pg_temp.u(5), 'hidden'),
  (pg_temp.e('c3'), 'Quête du dossier', pg_temp.u(1), 'public'),
  (pg_temp.e('c4'), 'Quête cachée du dossier', pg_temp.u(1), 'hidden');

CREATE FUNCTION pg_temp.ask(n int, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  IF n = 0 THEN
    PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
    SET LOCAL ROLE anon;
  ELSE
    PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', pg_temp.u(n)), true);
    SET LOCAL ROLE authenticated;
  END IF;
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
CREATE FUNCTION pg_temp.suggest(n int, t text, k text, changes text) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.ask(n, format('SELECT public.suggest_entity_edit(%L, %L::uuid, %L::jsonb, %L)', t, pg_temp.e(k), changes, 'Pour compléter'))
$$;
CREATE FUNCTION pg_temp.is_uuid(v text) RETURNS text LANGUAGE sql AS $$
  SELECT CASE WHEN public.integration_uuid(v) IS NOT NULL THEN 'uuid' ELSE v END
$$;
CREATE FUNCTION pg_temp.last_suggestion(k text) RETURNS uuid LANGUAGE sql AS $$
  SELECT id FROM public.entity_edit_suggestions WHERE entity_id = pg_temp.e(k) ORDER BY created_at DESC, id LIMIT 1
$$;

-- ── Suggestions ──────────────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.expect('une extérieure suggère une description à la guilde',
  pg_temp.is_uuid(pg_temp.suggest(3, 'guild', 'a1', '{"description": "  Une guilde du territoire  "}')), 'uuid');
SELECT pg_temp.expect('texte rogné à l''enregistrement',
  (SELECT changes->>'description' FROM public.entity_edit_suggestions WHERE id = pg_temp.last_suggestion('a1')), 'Une guilde du territoire');
SELECT pg_temp.expect('l''admin de la guilde est prévenu',
  (SELECT count(*)::text FROM public.notifications WHERE user_id = pg_temp.u(1) AND type = 'ENTITY_EDIT_SUGGESTED'
     AND data->>'sourceId' = pg_temp.last_suggestion('a1')::text), '1');
SELECT pg_temp.expect('un simple membre n''est pas prévenu',
  (SELECT count(*)::text FROM public.notifications WHERE user_id = pg_temp.u(2) AND type = 'ENTITY_EDIT_SUGGESTED'), '0');
SELECT pg_temp.expect('texte de remplissage refusé',
  pg_temp.suggest(3, 'guild', 'a1', '{"description": "Fiche en cours de complétion"}'), 'description : texte de remplissage, laisser vide plutôt');
SELECT pg_temp.expect('image générée refusée',
  pg_temp.suggest(3, 'guild', 'a1', '{"logo_url": "https://api.dicebear.com/x.svg"}'), 'logo_url : image générée, laisser vide plutôt');
SELECT pg_temp.expect('adresse non https refusée',
  pg_temp.suggest(3, 'guild', 'a1', '{"website_url": "http://exemple.org"}'), 'website_url : adresse https:// attendue');
SELECT pg_temp.expect('nom vidé refusé', pg_temp.suggest(3, 'guild', 'a1', '{"name": ""}'), 'name : ne peut pas être vide');
SELECT pg_temp.expect('solde refusé',
  split_part(pg_temp.suggest(3, 'organisation', 'b1', '{"coins_balance": "1000"}'), ' (', 1), 'coins_balance : champ non modifiable');
SELECT pg_temp.expect('visibilité d''une quête refusée',
  split_part(pg_temp.suggest(3, 'quest', 'c1', '{"access_mode": "public"}'), ' (', 1), 'access_mode : champ non modifiable');
SELECT pg_temp.expect('l''admin modifie directement plutôt',
  pg_temp.suggest(1, 'guild', 'a1', '{"description": "Autre"}'), 'Vous gérez cette fiche : modifiez-la directement');
SELECT pg_temp.expect('une quête cachée reste introuvable', pg_temp.suggest(3, 'quest', 'c2', '{"description": "Autre"}'), 'P0002');
SELECT pg_temp.expect('une fiche sans responsable ne reçoit pas de suggestion',
  pg_temp.suggest(3, 'organisation', 'b3', '{"description": "Autre"}'), 'Cette fiche n''a pas encore de responsable à qui suggérer une modification');
SELECT pg_temp.expect('une valeur déjà en place n''est pas une suggestion',
  pg_temp.suggest(3, 'guild', 'a1', '{"description": "Avant"}'), 'La fiche porte déjà ces valeurs');
SELECT pg_temp.expect('la même suggestion n''est pas envoyée deux fois',
  pg_temp.suggest(3, 'guild', 'a1', '{"description": "Une guilde du territoire"}'), '23505');
SELECT pg_temp.expect('personne n''écrit directement une suggestion',
  pg_temp.ask(3, format('INSERT INTO public.entity_edit_suggestions (entity_type, entity_id, suggested_by, changes) VALUES (%L, %L, %L, %L) RETURNING 1',
    'GUILD', pg_temp.e('a1'), pg_temp.u(3), '{"description": "x"}')), '42501');

-- Lecture : l'autrice et les responsables, personne d'autre.
SELECT pg_temp.expect('l''autrice lit sa suggestion', pg_temp.ask(3, 'SELECT count(*)::text FROM public.entity_edit_suggestions'), '1');
SELECT pg_temp.expect('l''admin lit la suggestion', pg_temp.ask(1, 'SELECT count(*)::text FROM public.entity_edit_suggestions'), '1');
SELECT pg_temp.expect('un membre ne la lit pas', pg_temp.ask(2, 'SELECT count(*)::text FROM public.entity_edit_suggestions'), '0');
SELECT pg_temp.expect('« À traiter » de l''admin',
  pg_temp.ask(1, 'SELECT total::text FROM public.home_pending_actions() WHERE kind = ''entity_edit'''), '1');
SELECT pg_temp.expect('rien dans « À traiter » de l''autrice',
  pg_temp.ask(3, 'SELECT count(*)::text FROM public.home_pending_actions() WHERE kind = ''entity_edit'''), '0');

-- Décision.
SELECT pg_temp.expect('un membre ne décide pas',
  pg_temp.ask(2, format('SELECT public.decide_entity_edit(%L, true)', pg_temp.last_suggestion('a1'))), 'P0002');
SELECT pg_temp.expect('un membre ne clôt pas non plus',
  pg_temp.ask(2, format('SELECT public.entity_edit_close(%L, false)', pg_temp.last_suggestion('a1'))), '42501');
SELECT pg_temp.expect('accepter sans écrire la fiche est refusé',
  pg_temp.ask(1, format('SELECT public.entity_edit_close(%L, true)', pg_temp.last_suggestion('a1'))),
  'La fiche ne porte pas les valeurs proposées : accepter passe par decide_entity_edit');
SELECT pg_temp.expect('l''admin accepte',
  pg_temp.ask(1, format('SELECT public.decide_entity_edit(%L, true)', pg_temp.last_suggestion('a1'))), 'accepted');
SELECT pg_temp.expect('la description est en ligne',
  (SELECT description FROM public.guilds WHERE id = pg_temp.e('a1')), 'Une guilde du territoire');
SELECT pg_temp.expect('l''autrice est prévenue',
  (SELECT count(*)::text FROM public.notifications WHERE user_id = pg_temp.u(3) AND type = 'ENTITY_EDIT_ACCEPTED'), '1');
SELECT pg_temp.expect('une suggestion traitée ne se décide plus',
  pg_temp.ask(1, format('SELECT public.decide_entity_edit(%L, false)', pg_temp.last_suggestion('a1'))), 'Cette suggestion a déjà été traitée');

-- Organisation : refus par son admin, plafond de cinq suggestions en attente.
SELECT pg_temp.expect('suggestion à l''organisation',
  pg_temp.is_uuid(pg_temp.suggest(3, 'organisation', 'b1', '{"mission_statement": "Mission 1"}')), 'uuid');
SELECT pg_temp.expect('l''admin de l''organisation refuse',
  pg_temp.ask(4, format('SELECT public.decide_entity_edit(%L, false, %L)', pg_temp.last_suggestion('b1'), 'Déjà prévu')), 'declined');
SELECT pg_temp.expect('l''organisation est inchangée',
  coalesce((SELECT mission_statement FROM public.companies WHERE id = pg_temp.e('b1')), 'vide'), 'vide');
SELECT pg_temp.expect('l''autrice apprend le refus',
  (SELECT data->'i18n'->'params'->>'note' FROM public.notifications WHERE user_id = pg_temp.u(3) AND type = 'ENTITY_EDIT_DECLINED'), 'Déjà prévu');
SELECT pg_temp.suggest(3, 'organisation', 'b1', format('{"mission_statement": "Mission %s"}', n)) FROM generate_series(2, 6) n;
SELECT pg_temp.expect('six suggestions en attente sur une fiche : refusé',
  pg_temp.suggest(3, 'organisation', 'b1', '{"mission_statement": "Mission 7"}'), '54000');

-- Quête : sa responsable décide.
SELECT pg_temp.expect('suggestion à la quête',
  pg_temp.is_uuid(pg_temp.suggest(2, 'quest', 'c1', '{"website_url": "https://exemple.org"}')), 'uuid');
SELECT pg_temp.expect('la responsable de la quête accepte',
  pg_temp.ask(5, format('SELECT public.decide_entity_edit(%L, true)', pg_temp.last_suggestion('c1'))), 'accepted');
SELECT pg_temp.expect('l''adresse est en ligne', (SELECT website_url FROM public.quests WHERE id = pg_temp.e('c1')), 'https://exemple.org');

-- ── Origine IA ───────────────────────────────────────────────────────────────────────────────────────────
-- Le dossier d'Alice : la guilde a2, l'organisation b2, les quêtes c3 et c4, et c1, une quête d'Emma qu'elle
-- n'a pas créée (ignorée), plus un id illisible (ignoré sans faire échouer la validation).
INSERT INTO public.integration_records (guild_id, validated_by, format, guild_created, created)
VALUES (pg_temp.e('a2'), pg_temp.u(1), 'ctg-integration/0.1', true, jsonb_build_object(
  'company', jsonb_build_object('id', pg_temp.e('b2'), 'created', true),
  'quests', jsonb_build_array(jsonb_build_object('id', pg_temp.e('c3')), jsonb_build_object('id', pg_temp.e('c4')),
                              jsonb_build_object('id', pg_temp.e('c1')), jsonb_build_object('id', 'pas-un-uuid'))));
SELECT pg_temp.expect('origines retenues',
  (SELECT string_agg(entity_type || ':' || right(entity_id::text, 2) || ':' || awaiting_confirmation, ',' ORDER BY entity_type, entity_id)
   FROM public.integration_origins WHERE entity_id IN (pg_temp.e('a2'), pg_temp.e('b2'), pg_temp.e('c1'), pg_temp.e('c3'), pg_temp.e('c4'))),
  'COMPANY:b2:false,GUILD:a2:true,QUEST:c3:false,QUEST:c4:false');
SELECT pg_temp.expect('un visiteur voit la mention de la guilde',
  pg_temp.ask(0, format('SELECT count(*)::text FROM public.integration_origins WHERE entity_id = %L', pg_temp.e('a2'))), '1');
SELECT pg_temp.expect('… pas celle d''une quête cachée',
  pg_temp.ask(0, format('SELECT count(*)::text FROM public.integration_origins WHERE entity_id = %L', pg_temp.e('c4'))), '0');
SELECT pg_temp.expect('… ni la trace du dossier',
  pg_temp.ask(0, 'SELECT count(record_id)::text FROM public.integration_origins'), '42501');
SELECT pg_temp.expect('… ni qui a confirmé',
  pg_temp.ask(3, 'SELECT count(confirmed_by)::text FROM public.integration_origins'), '42501');

-- ── Confirmation par une deuxième personne ───────────────────────────────────────────────────────────────
SELECT pg_temp.expect('celle qui a intégré ne confirme pas',
  pg_temp.ask(1, format('SELECT public.confirm_integrated_guild(%L)', pg_temp.e('a2'))), '42501');
SELECT pg_temp.expect('une extérieure ne confirme pas',
  pg_temp.ask(3, format('SELECT public.confirm_integrated_guild(%L)', pg_temp.e('a2'))), '42501');
SELECT pg_temp.expect('une guilde ordinaire n''attend rien',
  pg_temp.ask(2, format('SELECT public.confirm_integrated_guild(%L)', pg_temp.e('a1'))), 'P0002');
SELECT pg_temp.expect('un membre confirme',
  pg_temp.ask(2, format('SELECT public.confirm_integrated_guild(%L)', pg_temp.e('a2'))), 'true');
SELECT pg_temp.expect('la guilde n''attend plus',
  (SELECT awaiting_confirmation::text FROM public.integration_origins WHERE entity_type = 'GUILD' AND entity_id = pg_temp.e('a2')), 'false');
SELECT pg_temp.expect('la trace garde qui a confirmé',
  (SELECT (confirmed_by = pg_temp.u(2))::text FROM public.integration_records WHERE guild_id = pg_temp.e('a2')), 'true');
SELECT pg_temp.expect('celle qui a intégré est prévenue',
  (SELECT count(*)::text FROM public.notifications WHERE user_id = pg_temp.u(1) AND type = 'INTEGRATED_GUILD_CONFIRMED'), '1');
SELECT pg_temp.expect('une deuxième confirmation ne change rien',
  pg_temp.ask(2, format('SELECT public.confirm_integrated_guild(%L)', pg_temp.e('a2'))), 'false');

ROLLBACK;
