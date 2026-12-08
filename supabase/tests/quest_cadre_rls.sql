-- Test du cadre pour rejoindre une quête (20261230090000_quest_cadre.sql).
--
-- Une quête semi-sensible, sous validation, avec un lead et une contributrice ; une cotisante de la guilde (la face)
-- et une personne hors guilde ; un second cotisant pour la quête fermée. On vérifie, sous l'identité de chacune :
--   le lead publie le cadre, la contributrice passe en lecture seule jusqu'à l'accepter ; la face lit le cadre sans
--   les personnes pressenties ; la cotisante demande à rejoindre (cadre validé, intention), le lead accepte ; personne
--   n'écrit l'intention d'autrui ni ne se donne une acceptation ; une nouvelle version remet en lecture seule, sauf
--   édition rendue par le référent ; une quête fermée ne se rejoint pas.
--
-- Tout se passe dans une transaction annulée à la fin : rien n'est écrit. À lancer sur une base locale ou de
-- préproduction à jour des migrations :
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/quest_cadre_rls.sql

BEGIN;
SELECT set_config('request.jwt.claims', '{"sub":"c0000000-0000-4000-8000-000000000001"}', true);

INSERT INTO auth.users (id, email, aud, role) VALUES
  ('c0000000-0000-4000-8000-000000000001', 'test-coordination@quest-cadre.test', 'authenticated', 'authenticated'),
  ('c0000000-0000-4000-8000-000000000002', 'test-lead@quest-cadre.test', 'authenticated', 'authenticated'),
  ('c0000000-0000-4000-8000-000000000003', 'test-contributrice@quest-cadre.test', 'authenticated', 'authenticated'),
  ('c0000000-0000-4000-8000-000000000004', 'test-cotisante@quest-cadre.test', 'authenticated', 'authenticated'),
  ('c0000000-0000-4000-8000-000000000005', 'test-hors@quest-cadre.test', 'authenticated', 'authenticated'),
  ('c0000000-0000-4000-8000-000000000006', 'test-cotisant2@quest-cadre.test', 'authenticated', 'authenticated');
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@quest-cadre.test'
ON CONFLICT DO NOTHING;

INSERT INTO public.guilds (id, name, created_by_user_id, enable_membership)
VALUES ('c0000000-0000-4000-8000-0000000000a1', 'Guilde de test (cadre des quêtes)', 'c0000000-0000-4000-8000-000000000001', true);
INSERT INTO public.user_guild_memberships (guild_id, user_id, role, status, plan_code, current_period_end)
VALUES ('c0000000-0000-4000-8000-0000000000a1', 'c0000000-0000-4000-8000-000000000004', 'member', 'active', 'citoyen', now() + interval '30 days'),
       ('c0000000-0000-4000-8000-0000000000a1', 'c0000000-0000-4000-8000-000000000006', 'member', 'active', 'citoyen', now() + interval '30 days');
INSERT INTO public.quests (id, title, created_by_user_id, guild_id, owner_type, owner_id, is_draft, access_mode)
VALUES ('c0000000-0000-4000-8000-0000000000b1', 'Chantier de test', 'c0000000-0000-4000-8000-000000000001',
        'c0000000-0000-4000-8000-0000000000a1', 'GUILD', 'c0000000-0000-4000-8000-0000000000a1', false, 'members');
SELECT public.set_quest_register_entry('c0000000-0000-4000-8000-0000000000b1', 'c0000000-0000-4000-8000-000000000002', 'lead');
SELECT public.set_quest_register_entry('c0000000-0000-4000-8000-0000000000b1', 'c0000000-0000-4000-8000-000000000003', 'contributeur');
SELECT public.set_quest_entry_mode('c0000000-0000-4000-8000-0000000000b1', 'sous_validation');

SET LOCAL ROLE authenticated;
DO $$
DECLARE
  q constant uuid := 'c0000000-0000-4000-8000-0000000000b1';
  lead constant text := 'c0000000-0000-4000-8000-000000000002';
  contrib constant text := 'c0000000-0000-4000-8000-000000000003';
  cotisante constant text := 'c0000000-0000-4000-8000-000000000004';
  hors constant text := 'c0000000-0000-4000-8000-000000000005';
  v jsonb;
  v_req uuid;
  v_err text;
  cotisant2 constant text := 'c0000000-0000-4000-8000-000000000006';
BEGIN
  -- Le lead publie la version 1.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', lead, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', lead, true);
  IF public.publish_quest_cadre(q, 'Aménager la place', '{"reunions":"regulieres","enveloppe":"prevue"}'::jsonb,
                                ARRAY['Camille'], NULL) <> 1 THEN
    RAISE EXCEPTION 'ÉCHEC : le lead publie la version 1';
  END IF;
  BEGIN
    PERFORM public.publish_quest_cadre(q, 'Autre', '{}'::jsonb, '{}', NULL);
    RAISE EXCEPTION 'ÉCHEC : une version de base dépassée passe';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  BEGIN
    PERFORM public.publish_quest_cadre(q, 'Autre', '{"budget":"10"}'::jsonb, '{}', 1);
    RAISE EXCEPTION 'ÉCHEC : une rubrique inconnue passe';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  -- La contributrice : lecture seule tant qu'elle n'a pas accepté.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', contrib, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', contrib, true);
  IF public.quest_accepts_writes(q, contrib::uuid) THEN RAISE EXCEPTION 'ÉCHEC : cadre pas accepté, écriture permise'; END IF;
  BEGIN
    INSERT INTO public.feed_posts (author_user_id, context_type, context_id, content)
    VALUES (contrib::uuid, 'QUEST', q, 'Bonjour');
    RAISE EXCEPTION 'ÉCHEC : message écrit en lecture seule';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    UPDATE public.quest_participants SET cadre_version = 1 WHERE quest_id = q AND user_id = contrib::uuid;
    RAISE EXCEPTION 'ÉCHEC : acceptation écrite à la main';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  PERFORM public.accept_quest_cadre(q, 1);
  IF NOT public.quest_accepts_writes(q, contrib::uuid) THEN RAISE EXCEPTION 'ÉCHEC : cadre accepté, toujours en lecture'; END IF;
  v := public.quest_cadre(q);
  IF v->'cadre'->'pressenties' <> '["Camille"]'::jsonb THEN RAISE EXCEPTION 'ÉCHEC : le contenu voit les personnes pressenties : %', v; END IF;

  -- La cotisante (la face) : le cadre sans les personnes pressenties ; elle demande à rejoindre.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cotisante, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', cotisante, true);
  v := public.quest_cadre(q);
  IF (v->'cadre'->>'version')::int <> 1 OR v->'cadre'->'pressenties' <> 'null'::jsonb OR v->>'entry_mode' <> 'sous_validation' THEN
    RAISE EXCEPTION 'ÉCHEC : la face lit le cadre sans les personnes pressenties : %', v;
  END IF;
  IF EXISTS (SELECT 1 FROM public.quest_cadres WHERE quest_id = q) THEN RAISE EXCEPTION 'ÉCHEC : la face lit la table des cadres'; END IF;
  BEGIN
    PERFORM public.join_quest(q, 1, repeat('a', 301));
    RAISE EXCEPTION 'ÉCHEC : intention de 301 caractères acceptée';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  v := public.join_quest(q, 1, 'Je tiens la buvette');
  IF v->>'etat' <> 'demande' THEN RAISE EXCEPTION 'ÉCHEC : sous validation, une demande attendue : %', v; END IF;
  v_req := (v->>'request_id')::uuid;

  -- Hors guilde : rien.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', hors, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', hors, true);
  BEGIN
    PERFORM public.quest_cadre(q);
    RAISE EXCEPTION 'ÉCHEC : hors guilde, le cadre se lit';
  EXCEPTION WHEN no_data_found THEN NULL;
  END;

  -- Le lead accepte ; il ne peut ni écrire l'intention d'autrui ni être contourné.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', lead, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', lead, true);
  PERFORM public.decide_quest_join(v_req, true);
  IF NOT EXISTS (SELECT 1 FROM public.quest_participants WHERE quest_id = q AND user_id = cotisante::uuid
                 AND access_level = 'contributeur' AND intention = 'Je tiens la buvette' AND cadre_version = 1) THEN
    RAISE EXCEPTION 'ÉCHEC : acceptée, la cotisante est contributrice avec son intention et la version 1';
  END IF;
  BEGIN
    UPDATE public.quest_participants SET intention = 'Autre' WHERE quest_id = q AND user_id = cotisante::uuid;
    IF FOUND THEN RAISE EXCEPTION 'ÉCHEC : le lead a écrit l''intention d''autrui'; END IF;
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Version 2 : la contributrice repasse en lecture ; le référent rend l'édition à la cotisante pour cette version.
  IF public.publish_quest_cadre(q, 'Aménager la place et la rue', '{}'::jsonb, '{}', 1) <> 2 THEN
    RAISE EXCEPTION 'ÉCHEC : version 2';
  END IF;
  IF public.quest_accepts_writes(q, contrib::uuid) OR public.quest_accepts_writes(q, cotisante::uuid) THEN
    RAISE EXCEPTION 'ÉCHEC : version 2 pas acceptée, écriture permise';
  END IF;
  PERFORM public.set_quest_member_edit(q, cotisante::uuid, true);
  IF NOT public.quest_accepts_writes(q, cotisante::uuid) THEN RAISE EXCEPTION 'ÉCHEC : édition rendue par le référent'; END IF;
  v := public.quest_cadre_members(q);
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v->'members') m
                 WHERE m->>'user_id' = contrib AND (m->>'up_to_date')::boolean = false AND (m->>'read_only')::boolean) THEN
    RAISE EXCEPTION 'ÉCHEC : le tableau liste la contributrice qui n''a pas accepté : %', v;
  END IF;

  -- Fermée : on ne rejoint plus.
  PERFORM public.set_quest_entry_mode(q, 'ferme');
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cotisant2, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', cotisant2, true);
  BEGIN
    PERFORM public.join_quest(q, 2, 'Je veux venir');
    RAISE EXCEPTION 'ÉCHEC : quête fermée rejointe';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  RAISE NOTICE 'OK : cadre publié et versionné, lecture seule jusqu''à l''acceptation, demande et intention, quête fermée.';
END $$;
RESET ROLE;

ROLLBACK;
