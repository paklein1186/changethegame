-- Quêtes proposées à une guilde (20270112130000_guild_quest_proposals.sql, 20270117140000_guild_quest_proposals_25.sql,
-- 20270119100000_guild_quest_proposals_admin_direct.sql) : un membre propose, la coordination active ou refuse ; un admin
-- de la guilde voit sa quête créée tout de suite, sans seconde validation par sa propre guilde (PA, 2026-12-15).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/guild_quest_proposals_rls.sql
-- Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
INSERT INTO auth.users (id, email, aud, role) VALUES
  ('f9b20000-0000-4000-8000-000000000001', 'admin@gqp.test', 'authenticated', 'authenticated'),
  ('f9b20000-0000-4000-8000-000000000002', 'coadmin@gqp.test', 'authenticated', 'authenticated'),
  ('f9b20000-0000-4000-8000-000000000003', 'membre@gqp.test', 'authenticated', 'authenticated'),
  ('f9b20000-0000-4000-8000-000000000004', 'passant@gqp.test', 'authenticated', 'authenticated');
INSERT INTO public.profiles (user_id, name) VALUES
  ('f9b20000-0000-4000-8000-000000000001', 'admin'), ('f9b20000-0000-4000-8000-000000000002', 'coadmin'),
  ('f9b20000-0000-4000-8000-000000000003', 'membre'), ('f9b20000-0000-4000-8000-000000000004', 'passant')
ON CONFLICT DO NOTHING;
-- b1 : la guilde de l'admin (et du co-admin) ; b2 : un réseau où l'admin n'est que membre (comme Trois-Tiers).
INSERT INTO public.guilds (id, name, created_by_user_id) VALUES
  ('f9b20000-0000-4000-8000-0000000000b1', 'Guilde de test', 'f9b20000-0000-4000-8000-000000000001'),
  ('f9b20000-0000-4000-8000-0000000000b2', 'Réseau de test', 'f9b20000-0000-4000-8000-000000000002');
-- L'arrivée dans une guilde donne des XP, et grant_user_xp exige une personne connectée : les membres sont inscrits
-- au nom de l'admin, comme depuis l'écran.
SELECT set_config('request.jwt.claims', '{"sub":"f9b20000-0000-4000-8000-000000000001","role":"authenticated"}', true);
INSERT INTO public.guild_members (guild_id, user_id, role) VALUES
  ('f9b20000-0000-4000-8000-0000000000b1', 'f9b20000-0000-4000-8000-000000000001', 'ADMIN'),
  ('f9b20000-0000-4000-8000-0000000000b1', 'f9b20000-0000-4000-8000-000000000002', 'ADMIN'),
  ('f9b20000-0000-4000-8000-0000000000b1', 'f9b20000-0000-4000-8000-000000000003', 'MEMBER'),
  ('f9b20000-0000-4000-8000-0000000000b2', 'f9b20000-0000-4000-8000-000000000002', 'ADMIN'),
  ('f9b20000-0000-4000-8000-0000000000b2', 'f9b20000-0000-4000-8000-000000000001', 'MEMBER') ON CONFLICT DO NOTHING;
SELECT set_config('request.jwt.claims', '', true);

CREATE FUNCTION pg_temp.ask(p_user text, q text, p_role text DEFAULT 'authenticated') RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', CASE WHEN p_user IS NULL THEN json_build_object('role', p_role)::text
    ELSE json_build_object('sub', p_user, 'role', p_role)::text END, true);
  EXECUTE format('SET LOCAL ROLE %I', p_role);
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
CREATE FUNCTION pg_temp.proposal(p_title text) RETURNS public.guild_quest_proposals LANGUAGE sql AS $$
  SELECT * FROM public.guild_quest_proposals WHERE title = p_title ORDER BY created_at DESC LIMIT 1
$$;

-- Qui peut proposer
SELECT pg_temp.expect('un visiteur sans compte est refusé',
  pg_temp.ask(NULL, $q$SELECT public.propose_guild_quest('f9b20000-0000-4000-8000-0000000000b1', 'Quête anonyme')::text$q$, 'anon'), '42501');
SELECT pg_temp.expect('quelqu''un qui n''est pas de la guilde est refusé',
  pg_temp.ask('f9b20000-0000-4000-8000-000000000004', $q$SELECT public.propose_guild_quest('f9b20000-0000-4000-8000-0000000000b1', 'Quête du passant')::text$q$), '42501');
SELECT pg_temp.expect('l''activation directe n''est pas appelable par un compte',
  pg_temp.ask('f9b20000-0000-4000-8000-000000000001', $q$SELECT public.activate_guild_quest_proposal(gen_random_uuid(), 'f9b20000-0000-4000-8000-000000000001')::text$q$), '42501');

-- Un membre propose : la proposition attend la coordination, qui est prévenue.
SELECT pg_temp.expect('le membre propose une quête',
  (pg_temp.ask('f9b20000-0000-4000-8000-000000000003', $q$SELECT public.propose_guild_quest('f9b20000-0000-4000-8000-0000000000b1', 'Atelier compost', 'Composter ensemble', 'Au cœur du projet')::text$q$) IS NOT NULL)::text, 'true');
SELECT pg_temp.expect('… elle attend, sans quête',
  (SELECT p.status || '/' || (p.quest_id IS NULL)::text FROM pg_temp.proposal('Atelier compost') p), 'pending/true');
SELECT pg_temp.expect('… les deux admins sont prévenus',
  (SELECT count(*)::text FROM public.notifications WHERE type = 'GUILD_QUEST_PROPOSED' AND body LIKE '%Atelier compost%'
     AND user_id IN ('f9b20000-0000-4000-8000-000000000001', 'f9b20000-0000-4000-8000-000000000002')), '2');
SELECT pg_temp.expect('… et la voient dans « À traiter »',
  pg_temp.ask('f9b20000-0000-4000-8000-000000000002', $q$SELECT total::text FROM public.home_pending_actions() WHERE kind = 'quest_proposal' AND context_id = 'f9b20000-0000-4000-8000-0000000000b1'$q$), '1');

-- Un admin propose à sa propre guilde : la quête naît tout de suite (PA, 2026-12-15).
SELECT pg_temp.expect('l''admin propose une quête à sa guilde',
  (pg_temp.ask('f9b20000-0000-4000-8000-000000000001', $q$SELECT public.propose_guild_quest('f9b20000-0000-4000-8000-0000000000b1', 'Jardin partagé', 'Un potager pour le quartier', NULL, 'Claude')::text$q$) IS NOT NULL)::text, 'true');
SELECT pg_temp.expect('… la proposition est activée, l''admin en est le décideur',
  (SELECT p.status || '/' || (p.decided_by = p.proposed_by)::text || '/' || (p.decided_at IS NOT NULL)::text || '/' || (p.quest_id IS NOT NULL)::text
   FROM pg_temp.proposal('Jardin partagé') p), 'accepted/true/true/true');
SELECT pg_temp.expect('… son auteur lit la quête née sur sa ligne (ce que lit le MCP)',
  pg_temp.ask('f9b20000-0000-4000-8000-000000000001', $q$SELECT status || '/' || (quest_id IS NOT NULL)::text FROM public.guild_quest_proposals WHERE title = 'Jardin partagé'$q$), 'accepted/true');
SELECT pg_temp.expect('… la quête est publiée dans la guilde, à son nom',
  (SELECT q.guild_id::text || '/' || q.created_by_user_id::text || '/' || coalesce(q.is_draft, false)::text || '/' || q.description
   FROM public.quests q WHERE q.id = (pg_temp.proposal('Jardin partagé')).quest_id),
  'f9b20000-0000-4000-8000-0000000000b1/f9b20000-0000-4000-8000-000000000001/false/Un potager pour le quartier');
SELECT pg_temp.expect('… l''admin en est responsable',
  (SELECT qp.role::text || '/' || qp.access_level FROM public.quest_participants qp
   WHERE qp.quest_id = (pg_temp.proposal('Jardin partagé')).quest_id AND qp.user_id = 'f9b20000-0000-4000-8000-000000000001'), 'OWNER/lead');
SELECT pg_temp.expect('… la guilde l''accueille (hôte et affiliation)',
  (SELECT (SELECT count(*) FROM public.quest_hosts h WHERE h.quest_id = x.quest_id AND h.entity_id = 'f9b20000-0000-4000-8000-0000000000b1')::text || '/'
       || (SELECT count(*) FROM public.quest_affiliations a WHERE a.quest_id = x.quest_id AND a.entity_id = 'f9b20000-0000-4000-8000-0000000000b1')::text
   FROM pg_temp.proposal('Jardin partagé') x), '1/1');
SELECT pg_temp.expect('… personne n''est prévenu : il n''y a rien à décider',
  (SELECT count(*)::text FROM public.notifications WHERE type LIKE 'GUILD_QUEST_%' AND body LIKE '%Jardin partagé%'), '0');
SELECT pg_temp.expect('… « À traiter » du co-admin ne compte toujours que la proposition du membre',
  pg_temp.ask('f9b20000-0000-4000-8000-000000000002', $q$SELECT total::text FROM public.home_pending_actions() WHERE kind = 'quest_proposal' AND context_id = 'f9b20000-0000-4000-8000-0000000000b1'$q$), '1');

-- Le même admin propose à un réseau qu'il n'administre pas : la coordination de ce réseau décide, comme avant.
SELECT pg_temp.expect('l''admin propose une quête à un réseau dont il n''est que membre',
  (pg_temp.ask('f9b20000-0000-4000-8000-000000000001', $q$SELECT public.propose_guild_quest('f9b20000-0000-4000-8000-0000000000b2', 'Repair café')::text$q$) IS NOT NULL)::text, 'true');
SELECT pg_temp.expect('… elle attend la coordination du réseau',
  (SELECT p.status || '/' || (p.quest_id IS NULL)::text FROM pg_temp.proposal('Repair café') p), 'pending/true');
SELECT pg_temp.expect('… qui est prévenue',
  (SELECT count(*)::text FROM public.notifications WHERE type = 'GUILD_QUEST_PROPOSED' AND body LIKE '%Repair café%'
     AND user_id = 'f9b20000-0000-4000-8000-000000000002'), '1');
SELECT pg_temp.expect('… l''auteur ne l''active pas lui-même',
  pg_temp.ask('f9b20000-0000-4000-8000-000000000001', $q$SELECT public.decide_guild_quest_proposal((SELECT id FROM public.guild_quest_proposals WHERE title = 'Repair café'), 'accept')::text$q$), '42501');

-- La coordination active la proposition du membre : même écriture, le membre est prévenu et responsable.
SELECT pg_temp.expect('le co-admin active la quête du membre',
  (pg_temp.ask('f9b20000-0000-4000-8000-000000000002', $q$SELECT public.decide_guild_quest_proposal((SELECT id FROM public.guild_quest_proposals WHERE title = 'Atelier compost'), 'accept', 'Bienvenue')::text$q$) IS NOT NULL)::text, 'true');
SELECT pg_temp.expect('… décidée par le co-admin, avec son message',
  (SELECT p.status || '/' || p.decided_by::text || '/' || p.decision_note FROM pg_temp.proposal('Atelier compost') p),
  'accepted/f9b20000-0000-4000-8000-000000000002/Bienvenue');
SELECT pg_temp.expect('… le membre est responsable de la quête née',
  (SELECT qp.access_level FROM public.quest_participants qp
   WHERE qp.quest_id = (pg_temp.proposal('Atelier compost')).quest_id AND qp.user_id = 'f9b20000-0000-4000-8000-000000000003'), 'lead');
SELECT pg_temp.expect('… et prévenu',
  (SELECT count(*)::text FROM public.notifications WHERE type = 'GUILD_QUEST_ACCEPTED' AND user_id = 'f9b20000-0000-4000-8000-000000000003'), '1');
SELECT pg_temp.expect('… une proposition traitée ne se décide plus',
  pg_temp.ask('f9b20000-0000-4000-8000-000000000002', $q$SELECT public.decide_guild_quest_proposal((SELECT id FROM public.guild_quest_proposals WHERE title = 'Atelier compost'), 'decline')::text$q$), '22023');

-- Rattrapage (script pour Lovable) : une proposition restée en attente d'un admin de sa guilde, activée par le serveur.
INSERT INTO public.guild_quest_proposals (guild_id, proposed_by, title)
VALUES ('f9b20000-0000-4000-8000-0000000000b1', 'f9b20000-0000-4000-8000-000000000001', 'Ancienne proposition');
SELECT pg_temp.expect('le rattrapage active la proposition au nom de son auteur',
  (public.activate_guild_quest_proposal((pg_temp.proposal('Ancienne proposition')).id, 'f9b20000-0000-4000-8000-000000000001') IS NOT NULL)::text, 'true');
SELECT pg_temp.expect('… marquée activée par son auteur',
  (SELECT p.status || '/' || (p.decided_by = p.proposed_by)::text FROM pg_temp.proposal('Ancienne proposition') p), 'accepted/true');
DO $$
BEGIN
  PERFORM public.activate_guild_quest_proposal((pg_temp.proposal('Ancienne proposition')).id, 'f9b20000-0000-4000-8000-000000000001');
  RAISE EXCEPTION 'ÉCHEC : une proposition activée ne s''active pas deux fois';
EXCEPTION WHEN SQLSTATE '22023' THEN RAISE NOTICE 'OK : une proposition activée ne s''active pas deux fois';
END $$;
SELECT pg_temp.expect('… une seule quête pour elle',
  (SELECT count(*)::text FROM public.quests WHERE title = 'Ancienne proposition'), '1');

-- Une personne devenue admin qui active sa propre proposition ne se prévient pas elle-même.
INSERT INTO public.guild_quest_proposals (guild_id, proposed_by, title)
VALUES ('f9b20000-0000-4000-8000-0000000000b1', 'f9b20000-0000-4000-8000-000000000002', 'Proposée avant d''être admin');
SELECT pg_temp.expect('le co-admin active sa propre proposition',
  (pg_temp.ask('f9b20000-0000-4000-8000-000000000002', $q$SELECT public.decide_guild_quest_proposal((SELECT id FROM public.guild_quest_proposals WHERE title = 'Proposée avant d''être admin'), 'accept')::text$q$) IS NOT NULL)::text, 'true');
SELECT pg_temp.expect('… sans notification à lui-même',
  (SELECT count(*)::text FROM public.notifications WHERE type = 'GUILD_QUEST_ACCEPTED' AND user_id = 'f9b20000-0000-4000-8000-000000000002'), '0');

ROLLBACK;
