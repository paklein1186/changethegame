-- Réseau d'une guilde et acteurs de l'assistant ajoutés d'un clic (20270117235000_guild_network.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/guild_network.sql
-- Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
-- 1 admin des deux guildes · 2 membre de la guilde A · 3 passant · 4 contributeur d'une quête publique de A
-- 5 équipe d'une quête cachée de A
SELECT set_config('request.jwt.claims', '{"sub":"f5000000-0000-4000-8000-000000000001"}', true);
INSERT INTO auth.users (id, email, aud, role)
SELECT ('f5000000-0000-4000-8000-00000000000' || n)::uuid, 'p' || n || '@reseau.test', 'authenticated', 'authenticated' FROM generate_series(1, 5) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@reseau.test' ON CONFLICT DO NOTHING;

INSERT INTO public.guilds (id, name, created_by_user_id) VALUES
  ('f5000000-0000-4000-8000-0000000000a1', 'Réseau Être test', 'f5000000-0000-4000-8000-000000000001'),
  ('f5000000-0000-4000-8000-0000000000a2', 'RaYonne — École test Yonne', 'f5000000-0000-4000-8000-000000000001');
INSERT INTO public.guild_members (guild_id, user_id, role) VALUES
  ('f5000000-0000-4000-8000-0000000000a1', 'f5000000-0000-4000-8000-000000000001', 'ADMIN'),
  ('f5000000-0000-4000-8000-0000000000a2', 'f5000000-0000-4000-8000-000000000001', 'ADMIN'),
  ('f5000000-0000-4000-8000-0000000000a1', 'f5000000-0000-4000-8000-000000000002', 'MEMBER')
ON CONFLICT DO NOTHING;
INSERT INTO public.companies (id, name, awaiting_claim) VALUES
  ('f5000000-0000-4000-8000-0000000000c1', 'Ferme sans gestionnaire test', true),
  ('f5000000-0000-4000-8000-0000000000c2', 'Coopérative gérée test', false);

INSERT INTO public.guild_quest_classes (id, guild_id, code, label, access_mode)
VALUES ('f5000000-0000-4000-8000-0000000000e1', 'f5000000-0000-4000-8000-0000000000a1', 'socle', 'Socle', 'hidden');
INSERT INTO public.quests (id, title, created_by_user_id, guild_id, owner_type, owner_id, is_draft, access_mode) VALUES
  ('f5000000-0000-4000-8000-0000000000b1', 'Quête publique test', 'f5000000-0000-4000-8000-000000000001',
   'f5000000-0000-4000-8000-0000000000a1', 'GUILD', 'f5000000-0000-4000-8000-0000000000a1', false, 'public'),
  ('f5000000-0000-4000-8000-0000000000b3', 'Quête de RaYonne test', 'f5000000-0000-4000-8000-000000000001',
   'f5000000-0000-4000-8000-0000000000a2', 'GUILD', 'f5000000-0000-4000-8000-0000000000a2', false, 'public');
INSERT INTO public.quests (id, title, created_by_user_id, guild_id, owner_type, owner_id, is_draft, class_id) VALUES
  ('f5000000-0000-4000-8000-0000000000b2', 'Quête cachée test', 'f5000000-0000-4000-8000-000000000001',
   'f5000000-0000-4000-8000-0000000000a1', 'GUILD', 'f5000000-0000-4000-8000-0000000000a1', false, 'f5000000-0000-4000-8000-0000000000e1');
SELECT public.set_quest_register_entry('f5000000-0000-4000-8000-0000000000b1', 'f5000000-0000-4000-8000-000000000004', 'contributeur');
SELECT public.set_quest_register_entry('f5000000-0000-4000-8000-0000000000b2', 'f5000000-0000-4000-8000-000000000005', 'equipe');

-- RaYonne nomme ETRE partenaire de sa quête ; ETRE relie une fiche sans gestionnaire (en attente) et une
-- organisation gérée (en attente, reste privée) ; ETRE et la coopérative sont partenaires.
INSERT INTO public.guild_entity_links (guild_id, quest_id, entity_type, entity_id, link_type, status, requested_by) VALUES
  ('f5000000-0000-4000-8000-0000000000a2', 'f5000000-0000-4000-8000-0000000000b3', 'GUILD', 'f5000000-0000-4000-8000-0000000000a1', 'partner', 'validated', 'guild'),
  ('f5000000-0000-4000-8000-0000000000a1', NULL, 'COMPANY', 'f5000000-0000-4000-8000-0000000000c1', 'member', 'pending', 'guild'),
  ('f5000000-0000-4000-8000-0000000000a1', NULL, 'COMPANY', 'f5000000-0000-4000-8000-0000000000c2', 'network_place', 'pending', 'guild');
INSERT INTO public.partnerships (from_entity_type, from_entity_id, to_entity_type, to_entity_id, status, created_by_user_id)
VALUES ('GUILD', 'f5000000-0000-4000-8000-0000000000a1', 'COMPANY', 'f5000000-0000-4000-8000-0000000000c2', 'ACCEPTED', 'f5000000-0000-4000-8000-000000000001');

CREATE FUNCTION pg_temp.ask(n int, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', format('{"sub":"f5000000-0000-4000-8000-00000000000%s","role":"authenticated"}', n), true);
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

-- 1. Le réseau d'ETRE, vu par un passant
SELECT pg_temp.expect('RaYonne apparaît parmi les partenaires d''ETRE, par sa quête',
  pg_temp.ask(3, $q$SELECT string_agg(section || ':' || relation || ':' || via || ':' || quest_title, ',') FROM guild_network('f5000000-0000-4000-8000-0000000000a1') WHERE entity_id = 'f5000000-0000-4000-8000-0000000000a2'$q$),
  'partner:partner:their_quest:Quête de RaYonne test');
SELECT pg_temp.expect('la fiche sans gestionnaire se voit, marquée à confirmer',
  pg_temp.ask(3, $q$SELECT section || ':' || link_status || ':' || awaiting_claim FROM guild_network('f5000000-0000-4000-8000-0000000000a1') WHERE entity_id = 'f5000000-0000-4000-8000-0000000000c1'$q$),
  'member:unconfirmed:true');
SELECT pg_temp.expect('le lien en attente vers une organisation gérée reste privé, le partenariat se voit',
  pg_temp.ask(3, $q$SELECT string_agg(section || ':' || relation, ',') FROM guild_network('f5000000-0000-4000-8000-0000000000a1') WHERE entity_id = 'f5000000-0000-4000-8000-0000000000c2'$q$),
  'partner:partnership');
SELECT pg_temp.expect('la table elle-même : un passant lit le lien à confirmer, pas l''autre lien en attente',
  pg_temp.ask(3, $q$SELECT string_agg(entity_id::text, ',' ORDER BY entity_id) FROM guild_entity_links WHERE guild_id = 'f5000000-0000-4000-8000-0000000000a1' AND status = 'pending'$q$),
  'f5000000-0000-4000-8000-0000000000c1');
SELECT pg_temp.expect('un visiteur sans compte lit aussi le lien à confirmer',
  pg_temp.ask_anon($q$SELECT count(*)::text FROM guild_entity_links WHERE guild_id = 'f5000000-0000-4000-8000-0000000000a1' AND status = 'pending'$q$), '1');
SELECT pg_temp.expect('les personnes engagées dans une quête publique se voient, pas l''équipe d''une quête cachée',
  pg_temp.ask(3, $q$SELECT string_agg(entity_id::text || ':' || quest_title, ',') FROM guild_network('f5000000-0000-4000-8000-0000000000a1') WHERE section = 'person'$q$),
  'f5000000-0000-4000-8000-000000000004:Quête publique test');
SELECT pg_temp.expect('l''équipe de la quête cachée se voit d''elle-même',
  pg_temp.ask(5, $q$SELECT count(*)::text FROM guild_network('f5000000-0000-4000-8000-0000000000a1') WHERE section = 'person' AND entity_id = 'f5000000-0000-4000-8000-000000000005'$q$), '1');
SELECT pg_temp.expect('les membres ne sont pas recomptés parmi les personnes des quêtes',
  pg_temp.ask(1, $q$SELECT count(*)::text FROM guild_network('f5000000-0000-4000-8000-0000000000a1') WHERE section = 'person' AND entity_id = 'f5000000-0000-4000-8000-000000000001'$q$), '0');
SELECT pg_temp.expect('un visiteur sans compte ne reçoit aucune personne',
  pg_temp.ask_anon($q$SELECT count(*)::text FROM guild_network('f5000000-0000-4000-8000-0000000000a1') WHERE section = 'person'$q$), '0');
SELECT pg_temp.expect('vu de RaYonne : ETRE est partenaire de sa propre quête',
  pg_temp.ask(3, $q$SELECT section || ':' || via FROM guild_network('f5000000-0000-4000-8000-0000000000a2') WHERE entity_id = 'f5000000-0000-4000-8000-0000000000a1'$q$),
  'partner:own_quest');

-- 2. Les acteurs de l'assistant
DO $$
DECLARE r text; p_rayonne uuid; p_ferme uuid; p_site uuid; p_member uuid; p_invited uuid; p_need uuid; v_company uuid;
BEGIN
  r := pg_temp.ask(1, $q$SELECT public.save_assistant_proposals(NULL, '[
      {"kind": "acteur", "title": "RAYONNE - école test yonne", "role": "member"},
      {"kind": "acteur", "title": "Ferme nouvelle test réseau", "role": "network_place", "url": "https://ferme-nouvelle-test.example/accueil", "description": "Ferme pédagogique en maraîchage.", "source": "https://reseau.example/lieux"},
      {"kind": "acteur", "title": "La Ferme Nouvelle (autre nom)", "url": "https://www.ferme-nouvelle-test.example"},
      {"kind": "acteur", "title": "Collectif invité test"}]'::jsonb, 'veille', 'Claude', 'f5000000-0000-4000-8000-0000000000a1')::text$q$);
  SELECT id INTO p_rayonne FROM assistant_proposals WHERE payload->>'title' = 'RAYONNE - école test yonne';
  SELECT id INTO p_ferme FROM assistant_proposals WHERE payload->>'title' = 'Ferme nouvelle test réseau';
  SELECT id INTO p_site FROM assistant_proposals WHERE payload->>'title' = 'La Ferme Nouvelle (autre nom)';
  SELECT id INTO p_invited FROM assistant_proposals WHERE payload->>'title' = 'Collectif invité test';
  PERFORM pg_temp.expect('les propositions sont enregistrées sans rien créer',
    (SELECT count(*)::text FROM companies WHERE name ILIKE '%ferme nouvelle%'), '0');

  PERFORM pg_temp.expect('la guilde existante est trouvée malgré la casse et les accents',
    pg_temp.ask(1, format($q$SELECT entity_type || ':' || entity_id || ':' || can_add FROM my_assistant_actor_matches() WHERE proposal_id = %L$q$, p_rayonne)),
    'GUILD:f5000000-0000-4000-8000-0000000000a2:true');
  PERFORM pg_temp.expect('un acteur absent n''a pas de correspondance',
    pg_temp.ask(1, format($q$SELECT coalesce(entity_id::text, 'aucune') FROM my_assistant_actor_matches() WHERE proposal_id = %L$q$, p_ferme)), 'aucune');
  PERFORM pg_temp.expect('un passant ne lit pas les correspondances des autres',
    pg_temp.ask(3, $q$SELECT count(*)::text FROM my_assistant_actor_matches()$q$), '0');

  PERFORM pg_temp.expect('personne d''autre n''ajoute l''acteur',
    pg_temp.ask(3, format($q$SELECT add_assistant_actor(%L)::text$q$, p_rayonne)), 'P0002');
  PERFORM pg_temp.expect('RaYonne rejoint le réseau d''ETRE, sans nouvelle fiche',
    pg_temp.ask(1, format($q$SELECT (r->>'created') || ':' || (r->>'link_status') FROM (SELECT add_assistant_actor(%L) AS r) x$q$, p_rayonne)),
    'false:validated');
  PERFORM pg_temp.expect('le lien de membre du réseau est posé',
    (SELECT status FROM guild_entity_links WHERE guild_id = 'f5000000-0000-4000-8000-0000000000a1'
       AND entity_id = 'f5000000-0000-4000-8000-0000000000a2' AND quest_id IS NULL AND link_type = 'member'), 'validated');
  PERFORM pg_temp.expect('ajouter deux fois est refusé',
    pg_temp.ask(1, format($q$SELECT add_assistant_actor(%L)::text$q$, p_rayonne)), '22023');
  PERFORM pg_temp.expect('la proposition est publiée avec la fiche',
    (SELECT status || ':' || applied_id || ':' || (payload->>'entity_type') FROM assistant_proposals WHERE id = p_rayonne),
    'applied:f5000000-0000-4000-8000-0000000000a2:GUILD');

  r := pg_temp.ask(1, format($q$SELECT add_assistant_actor(%L)->>'entity_id'$q$, p_ferme));
  v_company := r::uuid;
  PERFORM pg_temp.expect('une fiche sans gestionnaire est créée, ajoutée par ETRE, avec la description sourcée',
    (SELECT (awaiting_claim AND added_by_guild_id = 'f5000000-0000-4000-8000-0000000000a1' AND logo_url IS NULL
       AND description = 'Ferme pédagogique en maraîchage.' AND website_url = 'https://ferme-nouvelle-test.example/accueil'
       AND NOT EXISTS (SELECT 1 FROM company_members WHERE company_id = v_company))::text FROM companies WHERE id = v_company), 'true');
  PERFORM pg_temp.expect('la trace garde la proposition',
    (SELECT (proposal_id = p_ferme AND user_id = 'f5000000-0000-4000-8000-000000000001')::text FROM actor_company_origins WHERE company_id = v_company), 'true');
  PERFORM pg_temp.expect('le lien de lieu du réseau est posé',
    (SELECT status FROM guild_entity_links WHERE guild_id = 'f5000000-0000-4000-8000-0000000000a1' AND entity_id = v_company AND link_type = 'network_place'), 'validated');
  PERFORM pg_temp.expect('le même site reprend la fiche, jamais une seconde',
    pg_temp.ask(1, format($q$SELECT add_assistant_actor(%L)->>'entity_id'$q$, p_site)), v_company::text);

  -- Un acteur invité à l'ancienne (publié sans fiche) reçoit le même bouton, sans changer de statut.
  PERFORM pg_temp.ask(1, format($q$UPDATE assistant_proposals SET status = 'applied', decided_at = now() WHERE id = %L RETURNING 1::text$q$, p_invited));
  PERFORM pg_temp.expect('l''acteur déjà invité est toujours proposé',
    pg_temp.ask(1, format($q$SELECT count(*)::text FROM my_assistant_actor_matches() WHERE proposal_id = %L$q$, p_invited)), '1');
  r := pg_temp.ask(1, format($q$SELECT add_assistant_actor(%L)->>'created'$q$, p_invited));
  PERFORM pg_temp.expect('sa fiche est créée d''un clic', r, 'true');
  PERFORM pg_temp.expect('il reste publié et reçoit l''id de sa fiche',
    (SELECT status || ':' || (applied_id IS NOT NULL) || ':' || (payload->>'entity_id' = applied_id::text) FROM assistant_proposals WHERE id = p_invited), 'applied:true:true');

  -- Un membre qui n'administre pas la guilde ne l'ajoute pas.
  r := pg_temp.ask(2, $q$SELECT public.save_assistant_proposals(NULL, '[{"kind": "acteur", "title": "Atelier du membre test"}]'::jsonb, 'conversation', NULL, 'f5000000-0000-4000-8000-0000000000a1')::text$q$);
  SELECT id INTO p_member FROM assistant_proposals WHERE payload->>'title' = 'Atelier du membre test';
  PERFORM pg_temp.expect('le membre voit qu''il ne peut pas l''ajouter',
    pg_temp.ask(2, format($q$SELECT can_add::text FROM my_assistant_actor_matches() WHERE proposal_id = %L$q$, p_member)), 'false');
  PERFORM pg_temp.expect('et la base le refuse', pg_temp.ask(2, format($q$SELECT add_assistant_actor(%L)::text$q$, p_member)), '42501');
  PERFORM pg_temp.expect('rien n''est créé pour lui', (SELECT count(*)::text FROM companies WHERE name = 'Atelier du membre test'), '0');

  -- Écarter : un acteur invité sans fiche oui, une autre proposition publiée non.
  r := pg_temp.ask(2, format($q$UPDATE assistant_proposals SET status = 'applied', decided_at = now() WHERE id = %L RETURNING 1::text$q$, p_member));
  PERFORM pg_temp.expect('un acteur invité sans fiche s''écarte',
    pg_temp.ask(2, format($q$UPDATE assistant_proposals SET status = 'dismissed' WHERE id = %L RETURNING status$q$, p_member)), 'dismissed');
  PERFORM pg_temp.expect('un acteur relié ne s''écarte plus',
    pg_temp.ask(1, format($q$UPDATE assistant_proposals SET status = 'dismissed' WHERE id = %L RETURNING status$q$, p_rayonne)), '22023');
END $$;

ROLLBACK;
