-- Liens de quête « non confirmés » vers une fiche sans gestionnaire (20270118110000_unconfirmed_quest_links.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/unconfirmed_quest_links.sql
-- Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
--
-- La guilde A a une quête publique et une quête cachée. Elles nomment :
--   une organisation sans gestionnaire (C1), une organisation gérée (C2), une guilde importée par un agent (G2).
-- Un passant lit les liens vers C1 et G2, marqués « non confirmé », jamais celui vers C2 en attente ni ceux de la
-- quête cachée. Une fois la fiche revendiquée, le lien redevient privé, arrive dans « À traiter » de son gestionnaire,
-- qui l'accepte ou le refuse par decide_guild_link.
BEGIN;
-- 1 responsable de la guilde et des quêtes · 2 passant · 3 revendique C1 · 4 admin de la plateforme
-- 5 admin de C2 · 6 gère l'agent importateur · 7 revendique G2 · 8 compte de l'agent
SELECT set_config('request.jwt.claims', '{"sub":"1c000000-0000-4000-8000-000000000001"}', true);
INSERT INTO auth.users (id, email, aud, role)
SELECT ('1c000000-0000-4000-8000-00000000000' || n)::uuid, 'p' || n || '@liens-non-confirmes.test', 'authenticated', 'authenticated'
FROM generate_series(1, 8) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@liens-non-confirmes.test'
ON CONFLICT (user_id) DO UPDATE SET name = EXCLUDED.name;
INSERT INTO public.user_roles (user_id, role) VALUES ('1c000000-0000-4000-8000-000000000004', 'admin');

INSERT INTO public.agents (id, name, creator_user_id, owner_type, owner_id, is_published, system_prompt, agent_user_id)
VALUES ('1c000000-0000-4000-8000-0000000000f1', 'Agent de test (liens)', '1c000000-0000-4000-8000-000000000006',
        'user', '1c000000-0000-4000-8000-000000000006', false, 'Test.', '1c000000-0000-4000-8000-000000000008');

INSERT INTO public.guilds (id, name, created_by_user_id, auto_created_by_agent_id) VALUES
  ('1c000000-0000-4000-8000-0000000000a1', 'Guilde des liens test', '1c000000-0000-4000-8000-000000000001', NULL),
  ('1c000000-0000-4000-8000-0000000000a2', 'Lieu importé test', '1c000000-0000-4000-8000-000000000008', '1c000000-0000-4000-8000-0000000000f1');
INSERT INTO public.guild_members (guild_id, user_id, role) VALUES
  ('1c000000-0000-4000-8000-0000000000a1', '1c000000-0000-4000-8000-000000000001', 'ADMIN'),
  ('1c000000-0000-4000-8000-0000000000a2', '1c000000-0000-4000-8000-000000000008', 'ADMIN')
ON CONFLICT DO NOTHING;
INSERT INTO public.companies (id, name, awaiting_claim) VALUES
  ('1c000000-0000-4000-8000-0000000000c1', 'Ferme à revendiquer test', true),
  ('1c000000-0000-4000-8000-0000000000c2', 'Coopérative gérée test', false);
INSERT INTO public.company_members (company_id, user_id, role)
VALUES ('1c000000-0000-4000-8000-0000000000c2', '1c000000-0000-4000-8000-000000000005', 'admin');

INSERT INTO public.quests (id, title, created_by_user_id, guild_id, owner_type, owner_id, is_draft, access_mode) VALUES
  ('1c000000-0000-4000-8000-0000000000b1', 'Quête publique test', '1c000000-0000-4000-8000-000000000001',
   '1c000000-0000-4000-8000-0000000000a1', 'GUILD', '1c000000-0000-4000-8000-0000000000a1', false, 'public'),
  ('1c000000-0000-4000-8000-0000000000b2', 'Quête cachée test', '1c000000-0000-4000-8000-000000000001',
   '1c000000-0000-4000-8000-0000000000a1', 'GUILD', '1c000000-0000-4000-8000-0000000000a1', false, 'hidden');

-- d1 public → C1 (non confirmé) · d2 public → C2 en attente (privé) · d3 public → C2 validé
-- d4 caché → C1 (non confirmé, mais la quête est cachée) · d5 public → G2 importée (non confirmé)
INSERT INTO public.guild_entity_links (id, guild_id, quest_id, entity_type, entity_id, link_type, status, requested_by, source_user_id, source_plan_code) VALUES
  ('1c000000-0000-4000-8000-0000000000d1', '1c000000-0000-4000-8000-0000000000a1', '1c000000-0000-4000-8000-0000000000b1', 'COMPANY', '1c000000-0000-4000-8000-0000000000c1', 'partner', 'pending', 'guild', '1c000000-0000-4000-8000-000000000001', NULL),
  ('1c000000-0000-4000-8000-0000000000d2', '1c000000-0000-4000-8000-0000000000a1', '1c000000-0000-4000-8000-0000000000b1', 'COMPANY', '1c000000-0000-4000-8000-0000000000c2', 'funder', 'pending', 'guild', NULL, NULL),
  ('1c000000-0000-4000-8000-0000000000d3', '1c000000-0000-4000-8000-0000000000a1', '1c000000-0000-4000-8000-0000000000b1', 'COMPANY', '1c000000-0000-4000-8000-0000000000c2', 'partner', 'validated', 'guild', NULL, NULL),
  ('1c000000-0000-4000-8000-0000000000d4', '1c000000-0000-4000-8000-0000000000a1', '1c000000-0000-4000-8000-0000000000b2', 'COMPANY', '1c000000-0000-4000-8000-0000000000c1', 'sponsor', 'pending', 'guild', NULL, NULL),
  ('1c000000-0000-4000-8000-0000000000d5', '1c000000-0000-4000-8000-0000000000a1', '1c000000-0000-4000-8000-0000000000b1', 'GUILD', '1c000000-0000-4000-8000-0000000000a2', 'place_concerned', 'pending', 'guild', NULL, NULL);

CREATE FUNCTION pg_temp.ask(n int, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', format('{"sub":"1c000000-0000-4000-8000-00000000000%s","role":"authenticated"}', n), true);
  SET LOCAL ROLE authenticated;
  BEGIN EXECUTE q INTO v_out; EXCEPTION WHEN OTHERS THEN v_out := SQLSTATE; END;
  RESET ROLE;
  RETURN v_out;
END $$;
CREATE FUNCTION pg_temp.ask_anon(q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
  SET LOCAL ROLE anon;
  BEGIN EXECUTE q INTO v_out; EXCEPTION WHEN OTHERS THEN v_out := SQLSTATE; END;
  RESET ROLE;
  RETURN v_out;
END $$;
CREATE FUNCTION pg_temp.expect(p_label text, p_got text, p_want text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_got IS DISTINCT FROM p_want THEN RAISE EXCEPTION 'ÉCHEC : % (attendu %, obtenu %)', p_label, p_want, p_got; END IF;
  RAISE NOTICE 'OK : %', p_label;
END $$;

-- 1. « Sans gestionnaire » : la règle des bannières de revendication
SELECT pg_temp.expect('sans gestionnaire : l''organisation à revendiquer et la guilde importée, pas les autres',
  pg_temp.ask(2, $q$SELECT concat_ws(',', entity_awaiting_claim('COMPANY', '1c000000-0000-4000-8000-0000000000c1')::text,
    entity_awaiting_claim('COMPANY', '1c000000-0000-4000-8000-0000000000c2')::text, entity_awaiting_claim('GUILD', '1c000000-0000-4000-8000-0000000000a2')::text,
    entity_awaiting_claim('GUILD', '1c000000-0000-4000-8000-0000000000a1')::text, entity_awaiting_claim('TERRITORY', '1c000000-0000-4000-8000-0000000000a1')::text)$q$),
  'true,false,true,false,false');

-- 2. Ce que lit un passant
SELECT pg_temp.expect('un passant lit les liens de la quête publique, ceux sans gestionnaire marqués « non confirmé »',
  pg_temp.ask(2, $q$SELECT string_agg(name || ':' || link_type || ':' || state, ',' ORDER BY name, link_type) FROM quest_entity_links('1c000000-0000-4000-8000-0000000000b1')$q$),
  'Coopérative gérée test:partner:validated,Ferme à revendiquer test:partner:unconfirmed,Lieu importé test:place_concerned:unconfirmed');
SELECT pg_temp.expect('un visiteur sans compte aussi',
  pg_temp.ask_anon($q$SELECT string_agg(state, ',' ORDER BY state) FROM quest_entity_links('1c000000-0000-4000-8000-0000000000b1')$q$),
  'unconfirmed,unconfirmed,validated');
SELECT pg_temp.expect('la table elle-même : le lien en attente vers une organisation gérée reste privé',
  pg_temp.ask(2, $q$SELECT string_agg(id::text, ',' ORDER BY id) FROM guild_entity_links WHERE quest_id IS NOT NULL AND status = 'pending'
    AND guild_id = '1c000000-0000-4000-8000-0000000000a1'$q$),
  '1c000000-0000-4000-8000-0000000000d1,1c000000-0000-4000-8000-0000000000d5');
SELECT pg_temp.expect('la quête cachée ne montre rien, même ses liens non confirmés',
  pg_temp.ask(2, $q$SELECT count(*)::text FROM quest_entity_links('1c000000-0000-4000-8000-0000000000b2')$q$), '0');
SELECT pg_temp.expect('qui a payé et par quelle formule restent fermés',
  pg_temp.ask(2, $q$SELECT source_user_id::text FROM guild_entity_links WHERE id = '1c000000-0000-4000-8000-0000000000d1'$q$), '42501');
SELECT pg_temp.expect('… pour un visiteur sans compte aussi',
  pg_temp.ask_anon($q$SELECT source_plan_code FROM guild_entity_links WHERE id = '1c000000-0000-4000-8000-0000000000d1'$q$), '42501');
SELECT pg_temp.expect('sur la fiche de l''organisation : la quête publique qui la nomme, non confirmée',
  pg_temp.ask(2, $q$SELECT string_agg(quest_title || ':' || state, ',') FROM quest_entity_links(NULL, 'COMPANY', '1c000000-0000-4000-8000-0000000000c1')$q$),
  'Quête publique test:unconfirmed');
SELECT pg_temp.expect('sans quête ni entité, rien',
  pg_temp.ask(2, $q$SELECT count(*)::text FROM quest_entity_links()$q$), '0');
SELECT pg_temp.expect('le réseau de la guilde : les deux structures non confirmées, pas l''organisation gérée en attente',
  pg_temp.ask(2, $q$SELECT string_agg(name || ':' || relation || ':' || link_status || ':' || via, ',' ORDER BY name, relation) FROM guild_network('1c000000-0000-4000-8000-0000000000a1') WHERE section = 'partner'$q$),
  'Coopérative gérée test:partner:validated:own_quest,Ferme à revendiquer test:partner:unconfirmed:own_quest,Lieu importé test:place_concerned:unconfirmed:own_quest');
SELECT pg_temp.expect('la fiche de la guilde importée montre la quête qui la nomme, non confirmée',
  pg_temp.ask(2, $q$SELECT relation || ':' || link_status || ':' || via || ':' || quest_title FROM guild_network('1c000000-0000-4000-8000-0000000000a2') WHERE entity_id = '1c000000-0000-4000-8000-0000000000a1'$q$),
  'place_concerned:unconfirmed:their_quest:Quête publique test');

-- 3. Les deux côtés lisent tout, avec l'état exact
SELECT pg_temp.expect('le responsable de la quête lit aussi la demande en attente',
  pg_temp.ask(1, $q$SELECT string_agg(link_type || ':' || state, ',' ORDER BY link_type) FROM quest_entity_links('1c000000-0000-4000-8000-0000000000b1') WHERE entity_id = '1c000000-0000-4000-8000-0000000000c2'$q$),
  'funder:pending,partner:validated');
SELECT pg_temp.expect('l''organisation gérée lit la demande qui l''attend',
  pg_temp.ask(5, $q$SELECT string_agg(link_type || ':' || state, ',' ORDER BY link_type) FROM quest_entity_links(NULL, 'COMPANY', '1c000000-0000-4000-8000-0000000000c2')$q$),
  'funder:pending,partner:validated');

-- 4. Avant la revendication, personne ne décide
SELECT pg_temp.expect('la future gestionnaire ne voit rien à traiter',
  pg_temp.ask(3, $q$SELECT count(*)::text FROM home_pending_actions() WHERE kind = 'link_entity'$q$), '0');
SELECT pg_temp.expect('ni n''accepte le lien',
  pg_temp.ask(3, $q$SELECT decide_guild_link('1c000000-0000-4000-8000-0000000000d1', 'accept')::text$q$), '42501');

-- 5. La fiche revendiquée : sa gestionnaire décide
DO $$
DECLARE r uuid;
BEGIN
  PERFORM pg_temp.ask(3, $q$SELECT request_company_claim('1c000000-0000-4000-8000-0000000000c1', 'Gérante')::text$q$);
  SELECT id INTO r FROM company_claim_requests WHERE company_id = '1c000000-0000-4000-8000-0000000000c1' AND status = 'pending';
  PERFORM pg_temp.ask(4, format('SELECT decide_company_claim(%L, true)::text', r));
END $$;
SELECT pg_temp.expect('revendiquée, la fiche n''attend plus',
  pg_temp.ask(2, $q$SELECT entity_awaiting_claim('COMPANY', '1c000000-0000-4000-8000-0000000000c1')::text$q$), 'false');
SELECT pg_temp.expect('le lien redevient une demande privée : le passant ne le lit plus',
  pg_temp.ask(2, $q$SELECT count(*)::text FROM quest_entity_links(NULL, 'COMPANY', '1c000000-0000-4000-8000-0000000000c1')$q$), '0');
SELECT pg_temp.expect('les deux liens arrivent dans « À traiter » de la gestionnaire',
  pg_temp.ask(3, $q$SELECT context_type || ':' || context_id || ':' || total FROM home_pending_actions() WHERE kind = 'link_entity'$q$),
  'COMPANY:1c000000-0000-4000-8000-0000000000c1:2');
SELECT pg_temp.expect('elle les lit, en attente',
  pg_temp.ask(3, $q$SELECT string_agg(link_type || ':' || state, ',' ORDER BY link_type) FROM quest_entity_links(NULL, 'COMPANY', '1c000000-0000-4000-8000-0000000000c1')$q$),
  'partner:pending,sponsor:pending');
SELECT pg_temp.expect('elle accepte le premier',
  pg_temp.ask(3, $q$SELECT decide_guild_link('1c000000-0000-4000-8000-0000000000d1', 'accept')::text$q$), '');
SELECT pg_temp.expect('elle refuse le second',
  pg_temp.ask(3, $q$SELECT decide_guild_link('1c000000-0000-4000-8000-0000000000d4', 'remove')::text$q$), '');
SELECT pg_temp.expect('le lien accepté se lit validé par tous, le refusé n''existe plus',
  pg_temp.ask(2, $q$SELECT string_agg(name || ':' || state, ',') FROM quest_entity_links(NULL, 'COMPANY', '1c000000-0000-4000-8000-0000000000c1')$q$),
  'Ferme à revendiquer test:validated');
SELECT pg_temp.expect('plus rien à traiter',
  pg_temp.ask(3, $q$SELECT count(*)::text FROM home_pending_actions() WHERE kind = 'link_entity'$q$), '0');

-- 6. La guilde importée revendiquée : la même chose
DO $$
DECLARE r uuid;
BEGIN
  PERFORM pg_temp.ask(7, $q$SELECT claim_auto_guild('1c000000-0000-4000-8000-0000000000a2', 'Coordinatrice du lieu')::text$q$);
  SELECT id INTO r FROM guild_claim_requests WHERE guild_id = '1c000000-0000-4000-8000-0000000000a2' AND status = 'pending';
  PERFORM pg_temp.ask(6, format('SELECT decide_guild_claim(%L, true)::text', r));
END $$;
SELECT pg_temp.expect('revendiquée, la guilde n''attend plus',
  pg_temp.ask(2, $q$SELECT entity_awaiting_claim('GUILD', '1c000000-0000-4000-8000-0000000000a2')::text$q$), 'false');
SELECT pg_temp.expect('le lien de la quête arrive dans « À traiter » de la nouvelle admin',
  pg_temp.ask(7, $q$SELECT context_type || ':' || total FROM home_pending_actions() WHERE kind = 'link_entity'$q$), 'GUILD:1');
SELECT pg_temp.expect('elle l''accepte',
  pg_temp.ask(7, $q$SELECT decide_guild_link('1c000000-0000-4000-8000-0000000000d5', 'accept')::text$q$), '');
SELECT pg_temp.expect('validé, il se lit de tous',
  pg_temp.ask_anon($q$SELECT state FROM quest_entity_links(NULL, 'GUILD', '1c000000-0000-4000-8000-0000000000a2')$q$), 'validated');

ROLLBACK;
