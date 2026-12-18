-- Veille de l'assistant (20270115150000_assistant_watch.sql, limite 20270119400000_assistant_watch_limits.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/assistant_watch.sql
-- Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
INSERT INTO auth.users (id, email, aud, role) VALUES
  ('f9f00000-0000-4000-8000-000000000001', 'lead@veille.test', 'authenticated', 'authenticated'),
  ('f9f00000-0000-4000-8000-000000000002', 'membre@veille.test', 'authenticated', 'authenticated'),
  ('f9f00000-0000-4000-8000-000000000003', 'passant@veille.test', 'authenticated', 'authenticated');
INSERT INTO public.profiles (user_id, name) VALUES
  ('f9f00000-0000-4000-8000-000000000001', 'lead'), ('f9f00000-0000-4000-8000-000000000002', 'membre'),
  ('f9f00000-0000-4000-8000-000000000003', 'passant')
ON CONFLICT DO NOTHING;
INSERT INTO public.quests (id, title, created_by_user_id, access_mode, entry_mode)
VALUES ('f9f00000-0000-4000-8000-0000000000a1', 'Quête veille', 'f9f00000-0000-4000-8000-000000000001', 'public', 'ouvert');

CREATE FUNCTION pg_temp.ask(p_user text, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN EXECUTE q INTO v_out; EXCEPTION WHEN OTHERS THEN v_out := SQLSTATE; END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  RETURN v_out;
END $$;
CREATE FUNCTION pg_temp.expect(p_label text, p_got text, p_want text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_got IS DISTINCT FROM p_want THEN RAISE EXCEPTION 'ÉCHEC : % (attendu %, obtenu %)', p_label, p_want, p_got; END IF;
  RAISE NOTICE 'OK : %', p_label;
END $$;

SELECT pg_temp.expect('le responsable propose un besoin, une nouvelle et une tâche',
INSERT INTO public.guilds (id, name, created_by_user_id) VALUES ('f9f00000-0000-4000-8000-0000000000b1', 'Guilde veille', 'f9f00000-0000-4000-8000-000000000001');
INSERT INTO public.guild_members (guild_id, user_id, role) VALUES
  ('f9f00000-0000-4000-8000-0000000000b1', 'f9f00000-0000-4000-8000-000000000001', 'ADMIN'),
  ('f9f00000-0000-4000-8000-0000000000b1', 'f9f00000-0000-4000-8000-000000000002', 'MEMBER') ON CONFLICT DO NOTHING;
INSERT INTO public.companies (id, name, org_type) VALUES ('f9f00000-0000-4000-8000-0000000000c1', 'Fondation veille', 'foundation');

-- Projets et acteurs
SELECT pg_temp.expect('l''admin propose un projet à sa guilde : créé en brouillon',
  pg_temp.ask('f9f00000-0000-4000-8000-000000000001', $q$SELECT r->'saved'->0->>'kind' || ':' || (SELECT payload->>'route' FROM public.assistant_proposals WHERE id = (r->'saved'->0->>'id')::uuid) FROM (SELECT public.save_assistant_proposals(NULL, '[{"kind": "projet", "title": "Jardin partagé", "nature": "idee"}]'::jsonb, 'veille', 'Claude', 'f9f00000-0000-4000-8000-0000000000b1') AS r) x$q$), 'projet:create');
SELECT pg_temp.expect('un membre propose un projet : envoyé à la coordination',
  pg_temp.ask('f9f00000-0000-4000-8000-000000000002', $q$SELECT (SELECT payload->>'route' FROM public.assistant_proposals WHERE id = (r->'saved'->0->>'id')::uuid) FROM (SELECT public.save_assistant_proposals(NULL, '[{"kind": "projet", "title": "Atelier vélo"}]'::jsonb, 'veille', NULL, 'f9f00000-0000-4000-8000-0000000000b1') AS r) x$q$), 'propose');
SELECT pg_temp.expect('un passant ne propose rien à une guilde',
  pg_temp.ask('f9f00000-0000-4000-8000-000000000003', $q$SELECT (r->'skipped'->0->>'reason') FROM (SELECT public.save_assistant_proposals(NULL, '[{"kind": "projet", "title": "Autre"}]'::jsonb, 'veille', NULL, 'f9f00000-0000-4000-8000-0000000000b1') AS r) x$q$), 'rejoignez d''abord la guilde');
SELECT pg_temp.expect('un besoin ne se propose pas sur une guilde',
  pg_temp.ask('f9f00000-0000-4000-8000-000000000001', $q$SELECT (r->'skipped'->0->>'reason') FROM (SELECT public.save_assistant_proposals(NULL, '[{"kind": "besoin", "title": "Un local"}]'::jsonb, 'veille', NULL, 'f9f00000-0000-4000-8000-0000000000b1') AS r) x$q$), 'besoins, ressources, nouvelles et tâches se proposent sur une quête');
SELECT pg_temp.expect('pas une quête et une guilde à la fois',
  pg_temp.ask('f9f00000-0000-4000-8000-000000000001', $q$SELECT public.save_assistant_proposals('f9f00000-0000-4000-8000-0000000000a1', '[{"kind": "acteur", "title": "X"}]'::jsonb, 'veille', NULL, 'f9f00000-0000-4000-8000-0000000000b1')::text$q$), '22023');
SELECT pg_temp.expect('un acteur présent garde son id, un acteur inventé le perd',
  pg_temp.ask('f9f00000-0000-4000-8000-000000000001', $q$SELECT string_agg(coalesce(p.payload->>'entity_id', 'aucun') || '/' || (p.payload->>'role') || '/' || p.source_visibility, ',' ORDER BY p.payload->>'title') FROM (SELECT public.save_assistant_proposals('f9f00000-0000-4000-8000-0000000000a1', '[
      {"kind": "acteur", "title": "Fondation veille", "role": "funder", "entity_type": "COMPANY", "entity_id": "f9f00000-0000-4000-8000-0000000000c1"},
      {"kind": "acteur", "title": "Inconnu", "entity_type": "COMPANY", "entity_id": "f9f00000-0000-4000-8000-0000000000c9", "source_visibility": "interne"}]'::jsonb, 'veille') AS r) x
      JOIN public.assistant_proposals p ON p.id IN (SELECT (e->>'id')::uuid FROM jsonb_array_elements(r->'saved') e)$q$),
  'f9f00000-0000-4000-8000-0000000000c1/funder/public,aucun/partner/interne');
SELECT pg_temp.expect('un rôle inconnu est ignoré',
  pg_temp.ask('f9f00000-0000-4000-8000-000000000001', $q$SELECT (r->'skipped'->0->>'reason') FROM (SELECT public.save_assistant_proposals('f9f00000-0000-4000-8000-0000000000a1', '[{"kind": "acteur", "title": "Y", "role": "member"}]'::jsonb) AS r) x$q$), 'rôle inconnu');

-- Publication automatique : seulement les types cochés, jamais projets ni acteurs, l'interne seulement si permis
SELECT pg_temp.expect('le responsable propose une nouvelle interne et une publique',
  pg_temp.ask('f9f00000-0000-4000-8000-000000000001', $q$SELECT jsonb_array_length(public.save_assistant_proposals('f9f00000-0000-4000-8000-0000000000a1', '[
      {"kind": "nouvelle", "title": "Nouvelle publique"}, {"kind": "nouvelle", "title": "Nouvelle interne", "source_visibility": "interne"}]'::jsonb, 'veille')->'saved')::text$q$), '2');
SELECT pg_temp.expect('sans réglage, l''assistant ne publie rien seul',
  pg_temp.ask('f9f00000-0000-4000-8000-000000000001', $q$UPDATE public.assistant_proposals SET status = 'auto_applied' WHERE payload->>'title' = 'Nouvelle publique' RETURNING 'ok'$q$), '42501');
SELECT pg_temp.expect('la personne coche les nouvelles',
  pg_temp.ask('f9f00000-0000-4000-8000-000000000001', $q$INSERT INTO public.assistant_settings (user_id, auto_kinds) VALUES ('f9f00000-0000-4000-8000-000000000001', '{nouvelle,tache}') RETURNING 'ok'$q$), 'ok');
SELECT pg_temp.expect('une nouvelle publique se publie seule',
  pg_temp.ask('f9f00000-0000-4000-8000-000000000001', $q$UPDATE public.assistant_proposals SET status = 'auto_applied' WHERE payload->>'title' = 'Nouvelle publique' RETURNING 'ok'$q$), 'ok');
SELECT pg_temp.expect('une nouvelle interne attend la personne',
  pg_temp.ask('f9f00000-0000-4000-8000-000000000001', $q$UPDATE public.assistant_proposals SET status = 'auto_applied' WHERE payload->>'title' = 'Nouvelle interne' RETURNING 'ok'$q$), '42501');
SELECT pg_temp.expect('un acteur ne se publie jamais seul',
  pg_temp.ask('f9f00000-0000-4000-8000-000000000001', $q$UPDATE public.assistant_proposals SET status = 'auto_applied' WHERE payload->>'title' = 'Fondation veille' RETURNING 'ok'$q$), '42501');
SELECT pg_temp.expect('un acteur absent passe « à inviter »',
  pg_temp.ask('f9f00000-0000-4000-8000-000000000001', $q$UPDATE public.assistant_proposals SET status = 'a_inviter' WHERE payload->>'title' = 'Inconnu' RETURNING decided_at IS NULL$q$), 'true');
SELECT pg_temp.expect('« à inviter » → invité',
  pg_temp.ask('f9f00000-0000-4000-8000-000000000001', $q$UPDATE public.assistant_proposals SET status = 'applied' WHERE payload->>'title' = 'Inconnu' RETURNING decided_at IS NOT NULL$q$), 'true');
SELECT pg_temp.expect('« À traiter » compte aussi les propositions sur une guilde',
  pg_temp.ask('f9f00000-0000-4000-8000-000000000002', $q$SELECT total::text FROM public.home_pending_actions() WHERE kind = 'assistant_proposal'$q$), '1');

SELECT pg_temp.expect('une proposition écartée ne revient pas',
  pg_temp.ask('f9f00000-0000-4000-8000-000000000001', $q$SELECT (r->'skipped'->0->>'reason') FROM (SELECT public.save_assistant_proposals('f9f00000-0000-4000-8000-0000000000a1', '[{"kind": "acteur", "title": "Fondation veille"}]'::jsonb) AS r) x$q$), 'déjà proposé');

-- Veilles
SELECT pg_temp.expect('créer une veille sur sa guilde et sa quête',
  pg_temp.ask('f9f00000-0000-4000-8000-000000000001', $q$INSERT INTO public.assistant_watches (label, guild_id, quest_ids, sources) VALUES ('Réseau', 'f9f00000-0000-4000-8000-0000000000b1', '{f9f00000-0000-4000-8000-0000000000a1}', '[{"url": "https://exemple.org"}]') RETURNING cadence$q$), 'hebdomadaire');
SELECT pg_temp.expect('une veille suit au moins une guilde ou une quête',
  pg_temp.ask('f9f00000-0000-4000-8000-000000000001', $q$INSERT INTO public.assistant_watches (label) VALUES ('Vide') RETURNING 'ok'$q$), '23514');
SELECT pg_temp.expect('personne ne lit la veille d''un autre',
  pg_temp.ask('f9f00000-0000-4000-8000-000000000002', $q$SELECT count(*)::text FROM public.assistant_watches$q$), '0');
SELECT pg_temp.expect('personne n''écrit une veille au nom d''un autre',
  pg_temp.ask('f9f00000-0000-4000-8000-000000000002', $q$INSERT INTO public.assistant_watches (user_id, label, guild_id) VALUES ('f9f00000-0000-4000-8000-000000000001', 'X', 'f9f00000-0000-4000-8000-0000000000b1') RETURNING 'ok'$q$), '42501');


-- 3 veilles actives au plus, sans limite pour les superadmins ; une veille en pause libère sa place (20270119400000).
SELECT pg_temp.expect('2e veille active',
  pg_temp.ask('f9f00000-0000-4000-8000-000000000001', $q$INSERT INTO public.assistant_watches (label, guild_id) VALUES ('Deux', 'f9f00000-0000-4000-8000-0000000000b1') RETURNING 'ok'$q$), 'ok');
SELECT pg_temp.expect('3e veille active',
  pg_temp.ask('f9f00000-0000-4000-8000-000000000001', $q$INSERT INTO public.assistant_watches (label, guild_id) VALUES ('Trois', 'f9f00000-0000-4000-8000-0000000000b1') RETURNING 'ok'$q$), 'ok');
SELECT pg_temp.expect('une 4e veille active est refusée',
  pg_temp.ask('f9f00000-0000-4000-8000-000000000001', $q$INSERT INTO public.assistant_watches (label, guild_id) VALUES ('Quatre', 'f9f00000-0000-4000-8000-0000000000b1') RETURNING 'ok'$q$), '54000');
SELECT pg_temp.expect('une 4e veille en pause passe',
  pg_temp.ask('f9f00000-0000-4000-8000-000000000001', $q$INSERT INTO public.assistant_watches (label, guild_id, active) VALUES ('Quatre', 'f9f00000-0000-4000-8000-0000000000b1', false) RETURNING 'ok'$q$), 'ok');
SELECT pg_temp.expect('la reprendre est refusé tant que 3 sont actives',
  pg_temp.ask('f9f00000-0000-4000-8000-000000000001', $q$UPDATE public.assistant_watches SET active = true WHERE label = 'Quatre' RETURNING 'ok'$q$), '54000');
SELECT pg_temp.expect('mettre une veille en pause',
  pg_temp.ask('f9f00000-0000-4000-8000-000000000001', $q$UPDATE public.assistant_watches SET active = false WHERE label = 'Deux' RETURNING 'ok'$q$), 'ok');
SELECT pg_temp.expect('libère la place',
  pg_temp.ask('f9f00000-0000-4000-8000-000000000001', $q$UPDATE public.assistant_watches SET active = true WHERE label = 'Quatre' RETURNING 'ok'$q$), 'ok');
INSERT INTO public.user_roles (user_id, role) VALUES ('f9f00000-0000-4000-8000-000000000003', 'superadmin');
SELECT pg_temp.expect('un superadmin n''a pas de limite',
  pg_temp.ask('f9f00000-0000-4000-8000-000000000003', $q$WITH ins AS (INSERT INTO public.assistant_watches (label, guild_id) SELECT 'Super ' || n, 'f9f00000-0000-4000-8000-0000000000b1' FROM generate_series(1, 12) n RETURNING 1) SELECT count(*)::text FROM ins$q$), '12');

ROLLBACK;
