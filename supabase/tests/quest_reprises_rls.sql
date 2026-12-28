-- Reprendre une quête ailleurs (20270119490000_quest_reprises.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/quest_reprises_rls.sql
-- Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
INSERT INTO auth.users (id, email, aud, role) VALUES
  ('f9e00000-0000-4000-8000-000000000001', 'lead@reprise.test', 'authenticated', 'authenticated'),
  ('f9e00000-0000-4000-8000-000000000002', 'repreneur@reprise.test', 'authenticated', 'authenticated'),
  ('f9e00000-0000-4000-8000-000000000003', 'coordination@reprise.test', 'authenticated', 'authenticated');
INSERT INTO public.profiles (user_id, name) VALUES
  ('f9e00000-0000-4000-8000-000000000001', 'lead'), ('f9e00000-0000-4000-8000-000000000002', 'repreneur'),
  ('f9e00000-0000-4000-8000-000000000003', 'coordination') ON CONFLICT DO NOTHING;
INSERT INTO public.territories (id, name, slug) VALUES ('f9e00000-0000-4000-8000-0000000000d1', 'Territoire de test', 'territoire-reprise-test');
INSERT INTO public.guilds (id, name, created_by_user_id) VALUES
  ('f9e00000-0000-4000-8000-0000000000b1', 'Réseau de test', 'f9e00000-0000-4000-8000-000000000003');
SELECT set_config('request.jwt.claims', '{"sub":"f9e00000-0000-4000-8000-000000000003","role":"authenticated"}', true);
INSERT INTO public.guild_members (guild_id, user_id, role) VALUES
  ('f9e00000-0000-4000-8000-0000000000b1', 'f9e00000-0000-4000-8000-000000000003', 'ADMIN'),
  ('f9e00000-0000-4000-8000-0000000000b1', 'f9e00000-0000-4000-8000-000000000002', 'MEMBER') ON CONFLICT DO NOTHING;
SELECT set_config('request.jwt.claims', '', true);
-- Une quête publique complète : tout ce qui ne doit pas suivre y est.
INSERT INTO public.quests (id, title, description, created_by_user_id, access_mode, status, cover_image_url, website_url,
                           mission_budget_min, credit_reward, price_fiat) VALUES
  ('f9e00000-0000-4000-8000-0000000000a1', 'Jardin partagé',
   'Un jardin. Écrire à anne@jardin.fr ou au 06 12 34 56 78, +32 470 12 34 56. Budget 2026-2027 : 12 000 euros.',
   'f9e00000-0000-4000-8000-000000000001', 'public', 'OPEN', 'https://exemple.org/a.jpg', 'https://exemple.org', 500, 30, 1000),
  ('f9e00000-0000-4000-8000-0000000000a2', 'Quête des membres', NULL, 'f9e00000-0000-4000-8000-000000000001', 'members', 'OPEN', NULL, NULL, NULL, 0, 0);
INSERT INTO public.quest_subtasks (id, quest_id, title, status, order_index, visibility, assignee_user_id, due_date, ctg_reward, credit_reward, evidence_url) VALUES
  ('f9e00000-0000-4000-8000-0000000000e1', 'f9e00000-0000-4000-8000-0000000000a1', 'Trouver un terrain', 'DONE', 0, NULL, 'f9e00000-0000-4000-8000-000000000001', '2026-01-01', 5, 10, 'https://exemple.org/p'),
  ('f9e00000-0000-4000-8000-0000000000e2', 'f9e00000-0000-4000-8000-0000000000a1', 'Tâche interne', 'TODO', 1, 'interne', NULL, NULL, 1, NULL, NULL),
  ('f9e00000-0000-4000-8000-0000000000e3', 'f9e00000-0000-4000-8000-0000000000a2', 'Tâche d''une autre quête', 'TODO', 0, NULL, NULL, NULL, 1, NULL, NULL);
INSERT INTO public.quest_needs (id, quest_id, title, category, status, created_by_user_id) VALUES
  ('f9e00000-0000-4000-8000-0000000000f1', 'f9e00000-0000-4000-8000-0000000000a1', 'Des outils', 'TOOLS', 'MET', 'f9e00000-0000-4000-8000-000000000001');
INSERT INTO public.quest_resources (id, quest_id, kind, title, offered_by, source) VALUES
  ('f9e00000-0000-4000-8000-0000000000c1', 'f9e00000-0000-4000-8000-0000000000a1', 'lieu', 'Une grange', NULL, 'projet'),
  ('f9e00000-0000-4000-8000-0000000000c2', 'f9e00000-0000-4000-8000-0000000000a1', 'temps', 'Mes samedis', 'f9e00000-0000-4000-8000-000000000001', 'adhesion');
INSERT INTO public.quest_cadres (quest_id, version, intention, modalites, pressenties) VALUES
  ('f9e00000-0000-4000-8000-0000000000a1', 1, 'Cultiver ensemble', '{"attentes": "Contact : anne@jardin.fr", "enveloppe": "prevue"}', '{Anne}');

CREATE FUNCTION pg_temp.ask(p_user text, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  IF p_user IS NULL THEN
    PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
    SET LOCAL ROLE anon;
  ELSE
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
  END IF;
  BEGIN EXECUTE q INTO v_out;
  EXCEPTION WHEN OTHERS THEN v_out := CASE WHEN SQLERRM LIKE 'quest_reprise.%' THEN SQLERRM ELSE SQLSTATE END;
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
-- Tout demander, y compris ce qui ne doit jamais suivre.
CREATE FUNCTION pg_temp.take(p_title text, p_type text DEFAULT NULL, p_id text DEFAULT NULL, p_source text DEFAULT 'a1') RETURNS text LANGUAGE sql AS $$
  SELECT format($q$SELECT public.reprise_quest('f9e00000-0000-4000-8000-0000000000%s', %L, 'f9e00000-0000-4000-8000-0000000000d1', 'Ici, en ville', %L, %L,
    ARRAY['f9e00000-0000-4000-8000-0000000000e1','f9e00000-0000-4000-8000-0000000000e2','f9e00000-0000-4000-8000-0000000000e3']::uuid[],
    ARRAY['f9e00000-0000-4000-8000-0000000000f1']::uuid[],
    ARRAY['f9e00000-0000-4000-8000-0000000000c1','f9e00000-0000-4000-8000-0000000000c2']::uuid[], true)::text$q$, p_source, p_title, p_type, p_id)
$$;
CREATE FUNCTION pg_temp.q(p_title text) RETURNS public.quests LANGUAGE sql AS $$ SELECT * FROM public.quests WHERE title = p_title $$;
\set lead '''f9e00000-0000-4000-8000-000000000001'''
\set moi '''f9e00000-0000-4000-8000-000000000002'''
\set coord '''f9e00000-0000-4000-8000-000000000003'''

-- Qui peut reprendre
SELECT pg_temp.expect('ouverte par défaut', (SELECT reprise_open::text FROM public.quests WHERE id = 'f9e00000-0000-4000-8000-0000000000a1'), 'true');
SELECT pg_temp.expect('sans compte : refusé', pg_temp.ask(NULL, pg_temp.take('Sans compte')), '42501');
SELECT pg_temp.expect('une quête réservée aux membres ne se reprend pas', pg_temp.ask(:lead, pg_temp.take('Membres', p_source => 'a2')), 'quest_reprise.not_open');
SELECT pg_temp.expect('le formulaire écarte la tâche interne et la ressource d''une personne',
  pg_temp.ask(:moi, $q$SELECT jsonb_array_length(f->'tasks') || '/' || jsonb_array_length(f->'needs') || '/' || jsonb_array_length(f->'resources')
    FROM public.quest_reprise_form('f9e00000-0000-4000-8000-0000000000a1') f$q$), '1/1/1');
SELECT pg_temp.expect('une organisation qu''on ne gère pas : refusé',
  pg_temp.ask(:moi, pg_temp.take('Orga', 'COMPANY', 'f9e00000-0000-4000-8000-0000000000b9')), 'quest_reprise.carrier');

-- Pour soi : un brouillon indépendant
SELECT pg_temp.expect('reprendre pour soi', (pg_temp.ask(:moi, pg_temp.take('Jardin en ville'))::jsonb ? 'quest_id')::text, 'true');
SELECT pg_temp.expect('brouillon, à moi, sans image, site, budget ni récompense',
  (SELECT concat_ws('/', is_draft, status, created_by_user_id = :moi, cover_image_url IS NULL, website_url IS NULL, mission_budget_min IS NULL, credit_reward, price_fiat)
   FROM pg_temp.q('Jardin en ville')), 't/DRAFT/t/t/t/t/0/0');
SELECT pg_temp.expect('e-mail et téléphones retirés, dates et montants gardés',
  (SELECT concat_ws('/', description LIKE '%@%', description LIKE '%34 56%', description LIKE '%2026-2027 : 12 000 euros%') FROM pg_temp.q('Jardin en ville')), 'f/f/t');
SELECT pg_temp.expect('une seule tâche, à faire, sans personne, date, preuve ni récompense',
  (SELECT string_agg(concat_ws('/', title, status, assignee_user_id IS NULL, due_date IS NULL, evidence_url IS NULL, ctg_reward::int, coalesce(credit_reward, 0)), ',')
   FROM public.quest_subtasks WHERE quest_id = (pg_temp.q('Jardin en ville')).id), 'Trouver un terrain/TODO/t/t/t/0/0');
SELECT pg_temp.expect('besoin rouvert, ressource du projet devenue besoin',
  (SELECT string_agg(concat_ws('/', title, category, status), ',' ORDER BY title) FROM public.quest_needs WHERE quest_id = (pg_temp.q('Jardin en ville')).id),
  'Des outils/TOOLS/OPEN,Une grange/PLACE/OPEN');
SELECT pg_temp.expect('cadre sans personnes, enveloppe ni contact',
  (SELECT concat_ws('/', version, intention, cardinality(pressenties), modalites) FROM public.quest_cadres WHERE quest_id = (pg_temp.q('Jardin en ville')).id),
  '1/Cultiver ensemble/0/{"attentes": "Contact :"}');
SELECT pg_temp.expect('seul participant : la personne qui reprend',
  (SELECT string_agg(user_id::text || access_level, ',') FROM public.quest_participants WHERE quest_id = (pg_temp.q('Jardin en ville')).id), :moi || 'lead');
SELECT pg_temp.expect('aucun pouvoir croisé',
  concat_ws('/', public.is_quest_admin((pg_temp.q('Jardin en ville')).id, :lead), public.is_quest_admin('f9e00000-0000-4000-8000-0000000000a1', :moi)), 'f/f');
SELECT pg_temp.expect('aucune récompense de création',
  pg_temp.ask(:moi, format($q$SELECT public.claim_xp_reward('quest_created', %L)->>'xp'$q$, (pg_temp.q('Jardin en ville')).id)), '0');

-- Filiation
SELECT pg_temp.expect('un brouillon ne compte pas, même pour les responsables de l''originale',
  pg_temp.ask(:lead, $q$SELECT public.quest_lineage('f9e00000-0000-4000-8000-0000000000a1')->>'count'$q$), '0');
SELECT pg_temp.expect('le brouillon ne se révèle pas aux autres',
  coalesce(pg_temp.ask(:lead, format('SELECT public.quest_lineage(%L)::text', (pg_temp.q('Jardin en ville')).id)), 'rien'), 'rien');
UPDATE public.quests SET is_draft = false, status = 'OPEN' WHERE title = 'Jardin en ville';
SELECT pg_temp.expect('publiée : visible sans compte, avec son territoire',
  pg_temp.ask(NULL, $q$SELECT (l->>'count') || (l->'reprises'->0->'territory'->>'name') FROM public.quest_lineage('f9e00000-0000-4000-8000-0000000000a1') l$q$), '1Territoire de test');
SELECT pg_temp.expect('la reprise montre l''originale',
  pg_temp.ask(NULL, format($q$SELECT public.quest_lineage(%L)->'source'->>'title'$q$, (pg_temp.q('Jardin en ville')).id)), 'Jardin partagé');
UPDATE public.quests SET access_mode = 'members' WHERE title = 'Jardin en ville';
SELECT pg_temp.expect('une reprise réservée ne compte pas',
  pg_temp.ask(:lead, $q$SELECT public.quest_lineage('f9e00000-0000-4000-8000-0000000000a1')->>'count'$q$), '0');
UPDATE public.quests SET access_mode = 'public' WHERE title = 'Jardin en ville';
UPDATE public.quests SET access_mode = 'hidden' WHERE id = 'f9e00000-0000-4000-8000-0000000000a1';
SELECT pg_temp.expect('originale devenue cachée : son titre ne sort plus',
  pg_temp.ask(:moi, format($q$SELECT concat_ws('/', l->>'is_reprise', l->'source') FROM public.quest_lineage(%L) l$q$, (pg_temp.q('Jardin en ville')).id)), 'true/null');
UPDATE public.quests SET access_mode = 'public' WHERE id = 'f9e00000-0000-4000-8000-0000000000a1';
SELECT pg_temp.expect('la table ne se lit pas', pg_temp.ask(:lead, 'SELECT count(*)::text FROM public.quest_reprises'), '42501');
SELECT pg_temp.expect('ni ne s''écrit', pg_temp.ask(:lead, $q$INSERT INTO public.quest_reprises (quest_id, what_changes) VALUES ('f9e00000-0000-4000-8000-0000000000a2', 'x') RETURNING 'ok'$q$), '42501');
SELECT pg_temp.expect('les fonctions internes ne s''appellent pas',
  pg_temp.ask(:moi, $q$SELECT public.quest_reprise_snapshot('f9e00000-0000-4000-8000-0000000000a2', '{}', '{}', '{}', true)::text$q$), '42501');

-- Guilde dont on est membre : proposition, puis activation par la coordination
SELECT pg_temp.expect('un membre propose', (pg_temp.ask(:moi, pg_temp.take('Jardin du réseau', 'GUILD', 'f9e00000-0000-4000-8000-0000000000b1'))::jsonb ? 'proposal_id')::text, 'true');
SELECT pg_temp.expect('aucune quête avant la décision', (SELECT count(*)::text FROM public.quests WHERE title = 'Jardin du réseau'), '0');

-- Refus d'un responsable
SELECT pg_temp.expect('un autre ne ferme pas la reprise', pg_temp.ask(:moi, $q$SELECT public.set_quest_reprise_open('f9e00000-0000-4000-8000-0000000000a1', false)::text$q$), '42501');
SELECT pg_temp.expect('un responsable la ferme', pg_temp.ask(:lead, $q$SELECT public.set_quest_reprise_open('f9e00000-0000-4000-8000-0000000000a1', false)::text$q$), '');
SELECT pg_temp.expect('fermée : refus', pg_temp.ask(:moi, pg_temp.take('Trop tard')), 'quest_reprise.not_open');
SELECT pg_temp.expect('fermée : la reprise déjà faite reste',
  pg_temp.ask(NULL, $q$SELECT concat_ws('/', l->>'can_reprise', l->>'count') FROM public.quest_lineage('f9e00000-0000-4000-8000-0000000000a1') l$q$), 'false/1');

SELECT pg_temp.expect('la coordination active la proposition faite avant la fermeture',
  (pg_temp.ask(:coord, (SELECT format($q$SELECT public.decide_guild_quest_proposal(%L, 'accept')::text$q$, id) FROM public.guild_quest_proposals WHERE title = 'Jardin du réseau'))
   = (pg_temp.q('Jardin du réseau')).id::text)::text, 'true');
SELECT pg_temp.expect('quête de la guilde, menée par le membre, avec son contenu et sa filiation',
  (SELECT concat_ws('/', q.guild_id = 'f9e00000-0000-4000-8000-0000000000b1', q.created_by_user_id = :moi, r.what_changes,
     (SELECT count(*) FROM public.quest_subtasks s WHERE s.quest_id = q.id), (SELECT count(*) FROM public.quest_needs n WHERE n.quest_id = q.id),
     (SELECT count(*) FROM public.quest_territories t WHERE t.quest_id = q.id))
   FROM pg_temp.q('Jardin du réseau') q JOIN public.quest_reprises r ON r.quest_id = q.id), 't/t/Ici, en ville/1/2/1');

-- Cinq par jour (deux déjà faites)
SELECT pg_temp.ask(:lead, $q$SELECT public.set_quest_reprise_open('f9e00000-0000-4000-8000-0000000000a1', true)::text$q$);
SELECT pg_temp.expect('la coordination reprend directement dans sa guilde',
  (pg_temp.ask(:coord, pg_temp.take('Jardin coordination', 'GUILD', 'f9e00000-0000-4000-8000-0000000000b1'))::jsonb ? 'quest_id')::text, 'true');
INSERT INTO public.quests (id, title, created_by_user_id) SELECT ('f9e00000-0000-4000-8000-00000000010' || n)::uuid, 'Autre ' || n, :moi FROM generate_series(1, 3) n;
INSERT INTO public.quest_reprises (quest_id, what_changes, created_by) SELECT ('f9e00000-0000-4000-8000-00000000010' || n)::uuid, 'x', :moi FROM generate_series(1, 3) n;
SELECT pg_temp.expect('la sixième du jour est refusée', pg_temp.ask(:moi, pg_temp.take('Sixième')), 'quest_reprise.daily_limit');
ROLLBACK;
