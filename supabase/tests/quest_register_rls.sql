-- Test du registre des quêtes (classes, niveaux suivi / contributeur / équipe / lead, tâches internes ou ouvertes).
--
-- Une quête « semi-sensible » (classe réservée aux membres) est lue directement dans la base par six personnes,
-- sous leur propre identité :
--   hors guilde → rien ; cotisant sans place au registre → la face (fiche, besoin public, tâche ouverte) ;
--   suivi → la face ; contributeur → le contenu sans les tâches internes ; équipe et lead → tout.
-- Une quête de classe « réservée à l'équipe » n'est vue que de l'équipe. Personne ne se donne seul un rôle
-- d'administration ni un niveau.
--
-- Tout se passe dans une transaction annulée à la fin : rien n'est écrit. À lancer sur une base locale ou de
-- préproduction à jour des migrations :
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/quest_register_rls.sql

BEGIN;
SELECT set_config('request.jwt.claims', '{"sub":"b0000000-0000-4000-8000-000000000001"}', true);

INSERT INTO auth.users (id, email, aud, role) VALUES
  ('b0000000-0000-4000-8000-000000000001', 'test-admin@quest-register.test', 'authenticated', 'authenticated'),
  ('b0000000-0000-4000-8000-000000000002', 'test-hors@quest-register.test', 'authenticated', 'authenticated'),
  ('b0000000-0000-4000-8000-000000000003', 'test-cotisant@quest-register.test', 'authenticated', 'authenticated'),
  ('b0000000-0000-4000-8000-000000000004', 'test-suivi@quest-register.test', 'authenticated', 'authenticated'),
  ('b0000000-0000-4000-8000-000000000005', 'test-contributeur@quest-register.test', 'authenticated', 'authenticated'),
  ('b0000000-0000-4000-8000-000000000006', 'test-equipe@quest-register.test', 'authenticated', 'authenticated'),
  ('b0000000-0000-4000-8000-000000000007', 'test-lead@quest-register.test', 'authenticated', 'authenticated');
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@quest-register.test'
ON CONFLICT DO NOTHING;

INSERT INTO public.guilds (id, name, created_by_user_id, enable_membership)
VALUES ('b0000000-0000-4000-8000-0000000000a1', 'Guilde de test (registre des quêtes)', 'b0000000-0000-4000-8000-000000000001', true);
INSERT INTO public.user_guild_memberships (guild_id, user_id, role, status, plan_code, current_period_end)
VALUES ('b0000000-0000-4000-8000-0000000000a1', 'b0000000-0000-4000-8000-000000000003', 'member', 'active', 'citoyen', now() + interval '30 days');

INSERT INTO public.guild_quest_classes (id, guild_id, code, label, access_mode) VALUES
  ('b0000000-0000-4000-8000-0000000000c1', 'b0000000-0000-4000-8000-0000000000a1', 'missions', 'Missions', 'members'),
  ('b0000000-0000-4000-8000-0000000000c2', 'b0000000-0000-4000-8000-0000000000a1', 'socle', 'Socle', 'hidden');

INSERT INTO public.quests (id, title, created_by_user_id, guild_id, owner_type, owner_id, is_draft, class_id) VALUES
  ('b0000000-0000-4000-8000-0000000000b1', 'Quête semi-sensible', 'b0000000-0000-4000-8000-000000000001',
   'b0000000-0000-4000-8000-0000000000a1', 'GUILD', 'b0000000-0000-4000-8000-0000000000a1', false, 'b0000000-0000-4000-8000-0000000000c1'),
  ('b0000000-0000-4000-8000-0000000000b2', 'Quête de l''équipe', 'b0000000-0000-4000-8000-000000000001',
   'b0000000-0000-4000-8000-0000000000a1', 'GUILD', 'b0000000-0000-4000-8000-0000000000a1', false, 'b0000000-0000-4000-8000-0000000000c2');
INSERT INTO public.quest_needs (quest_id, title, created_by_user_id, is_public) VALUES
  ('b0000000-0000-4000-8000-0000000000b1', 'Besoin public', 'b0000000-0000-4000-8000-000000000001', true),
  ('b0000000-0000-4000-8000-0000000000b1', 'Besoin interne', 'b0000000-0000-4000-8000-000000000001', false);
INSERT INTO public.quest_subtasks (quest_id, title, visibility) VALUES
  ('b0000000-0000-4000-8000-0000000000b1', 'Tâche ouverte', 'ouverte'),
  ('b0000000-0000-4000-8000-0000000000b1', 'Tâche interne', 'interne');
-- Entités liées (20270118110000) : un lien validé, un lien « non confirmé » vers une fiche sans gestionnaire, et une
-- demande en attente vers une organisation gérée. Les deux premiers se lisent avec le contenu de la quête ; la
-- demande, seulement de ses deux côtés.
INSERT INTO public.companies (id, name, awaiting_claim) VALUES
  ('b0000000-0000-4000-8000-0000000000e1', 'Organisation gérée (registre)', false),
  ('b0000000-0000-4000-8000-0000000000e2', 'Fiche sans gestionnaire (registre)', true);
INSERT INTO public.company_members (company_id, user_id, role)
VALUES ('b0000000-0000-4000-8000-0000000000e1', 'b0000000-0000-4000-8000-000000000001', 'admin');
INSERT INTO public.guild_entity_links (guild_id, quest_id, entity_type, entity_id, link_type, status, requested_by) VALUES
  ('b0000000-0000-4000-8000-0000000000a1', 'b0000000-0000-4000-8000-0000000000b1', 'COMPANY', 'b0000000-0000-4000-8000-0000000000e1', 'partner', 'validated', 'guild'),
  ('b0000000-0000-4000-8000-0000000000a1', 'b0000000-0000-4000-8000-0000000000b1', 'COMPANY', 'b0000000-0000-4000-8000-0000000000e2', 'funder', 'pending', 'guild'),
  ('b0000000-0000-4000-8000-0000000000a1', 'b0000000-0000-4000-8000-0000000000b1', 'COMPANY', 'b0000000-0000-4000-8000-0000000000e1', 'sponsor', 'pending', 'guild');
SELECT public.set_quest_register_entry('b0000000-0000-4000-8000-0000000000b1', u.id, u.lvl)
FROM (VALUES ('b0000000-0000-4000-8000-000000000004'::uuid, 'suivi'), ('b0000000-0000-4000-8000-000000000005'::uuid, 'contributeur'),
             ('b0000000-0000-4000-8000-000000000006'::uuid, 'equipe'), ('b0000000-0000-4000-8000-000000000007'::uuid, 'lead')) u(id, lvl);
SELECT public.set_quest_register_entry('b0000000-0000-4000-8000-0000000000b2', 'b0000000-0000-4000-8000-000000000005', 'contributeur');
SELECT public.set_quest_register_entry('b0000000-0000-4000-8000-0000000000b2', 'b0000000-0000-4000-8000-000000000006', 'equipe');

CREATE TEMP TABLE quest_register_result (person text, card int, needs int, tasks int, internal int, team_quest int, self_admin text, links text);
GRANT INSERT, SELECT ON quest_register_result TO anon, authenticated;

SET LOCAL ROLE authenticated;
DO $$
DECLARE
  who record;
  v_self text;
BEGIN
  FOR who IN SELECT * FROM (VALUES ('hors guilde', 'b0000000-0000-4000-8000-000000000002'), ('cotisant', 'b0000000-0000-4000-8000-000000000003'),
      ('suivi', 'b0000000-0000-4000-8000-000000000004'), ('contributeur', 'b0000000-0000-4000-8000-000000000005'),
      ('équipe', 'b0000000-0000-4000-8000-000000000006'), ('lead', 'b0000000-0000-4000-8000-000000000007')) p(person, id) LOOP
    PERFORM set_config('request.jwt.claims', json_build_object('sub', who.id, 'role', 'authenticated')::text, true);
    PERFORM set_config('request.jwt.claim.sub', who.id, true);
    -- Se donner seul le rôle de responsable : toujours refusé (sauf au lead, déjà responsable).
    BEGIN
      UPDATE public.quest_participants SET role = 'ADMIN'
      WHERE quest_id = 'b0000000-0000-4000-8000-0000000000b1' AND user_id = who.id::uuid;
      v_self := CASE WHEN FOUND THEN 'accepté' ELSE 'sans ligne' END;
    EXCEPTION WHEN insufficient_privilege THEN v_self := 'refusé';
    END;
    INSERT INTO quest_register_result SELECT who.person,
      (SELECT count(*) FROM public.quests WHERE id = 'b0000000-0000-4000-8000-0000000000b1'),
      (SELECT count(*) FROM public.quest_needs WHERE quest_id = 'b0000000-0000-4000-8000-0000000000b1'),
      (SELECT count(*) FROM public.quest_subtasks WHERE quest_id = 'b0000000-0000-4000-8000-0000000000b1'),
      (SELECT count(*) FROM public.quest_subtasks WHERE quest_id = 'b0000000-0000-4000-8000-0000000000b1' AND visibility = 'interne'),
      (SELECT count(*) FROM public.quests WHERE id = 'b0000000-0000-4000-8000-0000000000b2'),
      v_self,
      (SELECT coalesce(string_agg(state, ',' ORDER BY state), '') FROM public.quest_entity_links('b0000000-0000-4000-8000-0000000000b1') WHERE state <> 'pending');
  END LOOP;
END $$;
RESET ROLE;

DO $$
DECLARE r record;
  expected jsonb := '{
    "hors guilde":  [0,0,0,0,0,"sans ligne",""],
    "cotisant":     [1,1,1,0,0,"sans ligne",""],
    "suivi":        [1,1,1,0,0,"refusé",""],
    "contributeur": [1,2,1,0,0,"refusé","unconfirmed,validated"],
    "équipe":       [1,2,2,1,1,"refusé","unconfirmed,validated"],
    "lead":         [1,2,2,1,0,"accepté","unconfirmed,validated"]}';
BEGIN
  FOR r IN SELECT * FROM quest_register_result LOOP
    RAISE NOTICE '% : fiche %, besoins %, tâches % (internes %), quête de l''équipe %, se faire responsable : %, entités liées : %',
      r.person, r.card, r.needs, r.tasks, r.internal, r.team_quest, r.self_admin, r.links;
    IF jsonb_build_array(r.card, r.needs, r.tasks, r.internal, r.team_quest, r.self_admin, r.links) <> expected->r.person THEN
      RAISE EXCEPTION 'ÉCHEC : % (attendu %)', row_to_json(r), expected->r.person;
    END IF;
  END LOOP;
  IF (SELECT count(*) FROM quest_register_result) <> 6 THEN RAISE EXCEPTION 'ÉCHEC : lectures manquantes'; END IF;
  RAISE NOTICE 'OK : chacun ne voit que son niveau dans la quête.';
END $$;

ROLLBACK;
