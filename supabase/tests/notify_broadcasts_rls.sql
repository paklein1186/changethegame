-- Diffusions et publications (20270113190000_notify_broadcasts.sql) : chaque annonce relit la ligne écrite,
-- vérifie l'appelant et choisit les destinataires ; une quête cachée ne s'annonce qu'à qui la voit.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/notify_broadcasts_rls.sql
-- À lancer sur une base locale ou de préproduction. Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
-- 1 Alice, admin de la guilde et responsable des quêtes · 2 Bruno, membre · 3 Chloé, extérieure, abonnée de Bruno
-- 4 David, abonné d'Alice · 5 Emma, abonnée de la guilde · 6 Farid, équipe des quêtes · 7 Gaëlle, membre du pod
-- 8 Hugo, contributeur des quêtes · 9 Inès, membre
INSERT INTO auth.users (id, email, aud, role)
SELECT ('f9600000-0000-4000-8000-00000000000' || n)::uuid, 'p' || n || '@diffusions.test', 'authenticated', 'authenticated' FROM generate_series(1, 9) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, (ARRAY['Alice','Bruno','Chloé','David','Emma','Farid','Gaëlle','Hugo','Inès'])[substr(u.email, 2, 1)::int]
FROM auth.users u WHERE u.email LIKE '%@diffusions.test'
ON CONFLICT (user_id) DO UPDATE SET name = EXCLUDED.name;

CREATE FUNCTION pg_temp.u(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('f9600000-0000-4000-8000-00000000000' || n)::uuid $$;
CREATE FUNCTION pg_temp.e(k text) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('f9600000-0000-4000-8000-0000000000' || k)::uuid $$;

INSERT INTO public.guilds (id, name, created_by_user_id) VALUES (pg_temp.e('a1'), 'Guilde de test (diffusions)', pg_temp.u(1));
INSERT INTO public.guild_members (guild_id, user_id, role)
VALUES (pg_temp.e('a1'), pg_temp.u(1), 'ADMIN'), (pg_temp.e('a1'), pg_temp.u(2), 'MEMBER'), (pg_temp.e('a1'), pg_temp.u(9), 'MEMBER')
ON CONFLICT DO NOTHING;
INSERT INTO public.follows (follower_id, target_type, target_id)
VALUES (pg_temp.u(4), 'USER', pg_temp.u(1)::text), (pg_temp.u(5), 'GUILD', pg_temp.e('a1')::text), (pg_temp.u(3), 'USER', pg_temp.u(2)::text);
INSERT INTO public.discussion_rooms (id, created_by_user_id, scope_type, scope_id, name, audience_type)
VALUES (pg_temp.e('b1'), pg_temp.u(1), 'GUILD', pg_temp.e('a1'), 'Bureau', 'ADMINS_ONLY');

-- Quêtes de la guilde : c1 publique, c2 réservée à l'équipe, c3 réservée aux membres, c4 clôturée.
INSERT INTO public.quests (id, title, created_by_user_id, guild_id, access_mode)
VALUES (pg_temp.e('c1'), 'Quête ouverte', pg_temp.u(1), pg_temp.e('a1'), 'public'),
  (pg_temp.e('c2'), 'Quête cachée', pg_temp.u(1), pg_temp.e('a1'), 'hidden'),
  (pg_temp.e('c3'), 'Quête des membres', pg_temp.u(1), pg_temp.e('a1'), 'members'),
  (pg_temp.e('c4'), 'Quête close', pg_temp.u(1), pg_temp.e('a1'), 'public');
UPDATE public.quests SET closed_at = now() - interval '1 day' WHERE id = pg_temp.e('c4');
INSERT INTO public.quest_participants (quest_id, user_id, role, access_level)
SELECT q, p.u, p.r, p.l FROM unnest(ARRAY[pg_temp.e('c1'), pg_temp.e('c2'), pg_temp.e('c4')]) q,
  (VALUES (pg_temp.u(1), 'ADMIN', 'lead'), (pg_temp.u(6), 'COLLABORATOR', 'equipe'), (pg_temp.u(8), 'MEMBER', 'contributeur')) p(u, r, l);

CREATE FUNCTION pg_temp.ask(n int, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', pg_temp.u(n)), true);
  SET LOCAL ROLE authenticated;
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
-- n appelle fn(id de la ligne) ; rend le nombre de notifications écrites, ou le code d'erreur.
CREATE FUNCTION pg_temp.call(n int, fn text, k text) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.ask(n, format('SELECT (public.%I(%L::uuid))->>''inserted''', fn, pg_temp.e(k)))
$$;
-- Ce que chacun a reçu pour une ligne : « destinataire:type », triés.
CREATE FUNCTION pg_temp.got(k text) RETURNS text LANGUAGE sql AS $$
  SELECT coalesce(string_agg(p.name || ':' || n.type, ',' ORDER BY p.name, n.type), '')
  FROM notifications n JOIN profiles p ON p.user_id = n.user_id
  WHERE n.sender_user_id IS NOT NULL AND n.data->>'sourceId' = pg_temp.e(k)::text
$$;

-- Publications
INSERT INTO public.feed_posts (id, author_user_id, context_type, context_id, content, visibility, room_id)
VALUES (pg_temp.e('d1'), pg_temp.u(1), 'GUILD', pg_temp.e('a1'), 'Bonjour la guilde', 'public', NULL),
  (pg_temp.e('d2'), pg_temp.u(2), 'GUILD', pg_temp.e('a1'), 'Bonjour de Bruno', 'public', NULL),
  (pg_temp.e('d3'), pg_temp.u(1), 'GUILD', pg_temp.e('a1'), 'Au bureau', 'public', pg_temp.e('b1')),
  (pg_temp.e('d4'), pg_temp.u(3), 'USER', pg_temp.u(2), 'Sur ton mur', 'public', NULL),
  (pg_temp.e('d5'), pg_temp.u(1), 'GUILD', pg_temp.e('a1'), 'Pour les admins', 'admins', NULL),
  (pg_temp.e('d7'), pg_temp.u(1), NULL, NULL, 'Publication personnelle', 'public', NULL);
INSERT INTO public.feed_posts (id, author_user_id, context_type, context_id, content, visibility, created_at)
VALUES (pg_temp.e('d6'), pg_temp.u(1), 'GUILD', pg_temp.e('a1'), 'Ancienne', 'public', now() - interval '20 minutes');

SELECT pg_temp.expect('un autre n''annonce pas la publication d''Alice', pg_temp.call(2, 'notify_feed_post', 'd1'), '42501');
SELECT pg_temp.expect('une publication de plus de 15 minutes ne s''annonce plus', pg_temp.call(1, 'notify_feed_post', 'd6'), '42501');
SELECT pg_temp.expect('l''admin annonce sa publication', pg_temp.call(1, 'notify_feed_post', 'd1'), '4');
SELECT pg_temp.expect('membres et abonnés de la guilde, abonnés d''Alice', pg_temp.got('d1'),
  'Bruno:FOLLOWED_ENTITY_NEW_POST,David:FOLLOWED_USER_NEW_POST,Emma:FOLLOWED_ENTITY_NEW_POST,Inès:FOLLOWED_ENTITY_NEW_POST');
SELECT pg_temp.expect('le texte vient de la base',
  (SELECT title || ' | ' || body FROM notifications WHERE user_id = pg_temp.u(2) AND data->>'sourceId' = pg_temp.e('d1')::text),
  'Nouvelle publication dans Guilde de test (diffusions) | Alice a publié dans Guilde de test (diffusions)');
SELECT pg_temp.expect('une seconde annonce n''écrit rien', pg_temp.call(1, 'notify_feed_post', 'd1'), '0');
SELECT pg_temp.expect('un simple membre ne prévient pas toute la guilde, seulement ses abonnés', pg_temp.call(2, 'notify_feed_post', 'd2'), '1');
SELECT pg_temp.expect('Chloé, abonnée de Bruno', pg_temp.got('d2'), 'Chloé:FOLLOWED_USER_NEW_POST');
SELECT pg_temp.expect('un salon réservé aux admins ne prévient que ceux qui le voient', pg_temp.call(1, 'notify_feed_post', 'd3'), '0');
SELECT pg_temp.expect('une publication réservée aux admins ne va qu''aux admins', pg_temp.call(1, 'notify_feed_post', 'd5'), '0');
SELECT pg_temp.expect('une publication personnelle ne prévient personne, comme avant', pg_temp.call(1, 'notify_feed_post', 'd7'), '0');
SELECT pg_temp.expect('sur le mur de Bruno, Bruno est prévenu', pg_temp.call(3, 'notify_feed_post', 'd4'), '1');
SELECT pg_temp.expect('Bruno reçoit la publication sur son mur', pg_temp.got('d4'), 'Bruno:FOLLOWED_USER_NEW_POST');

-- Quêtes créées : la guilde et les abonnés, chacun seulement s'il voit la quête
SELECT pg_temp.expect('seule la personne qui a créé la quête l''annonce', pg_temp.call(2, 'notify_quest_created', 'c1'), '42501');
SELECT pg_temp.expect('quête publique : membres de la guilde et abonnés', pg_temp.call(1, 'notify_quest_created', 'c1'), '3');
SELECT pg_temp.expect('les membres sont prévenus comme guilde, David comme abonné', pg_temp.got('c1'),
  'Bruno:GUILD_QUEST_CREATED,David:QUEST_CREATED,Inès:GUILD_QUEST_CREATED');
SELECT pg_temp.expect('une quête réservée à l''équipe ne s''annonce à personne d''autre', pg_temp.call(1, 'notify_quest_created', 'c2'), '0');
SELECT pg_temp.expect('une quête des membres ne va pas aux abonnés extérieurs', pg_temp.call(1, 'notify_quest_created', 'c3'), '2');
SELECT pg_temp.expect('seuls les membres de la guilde', pg_temp.got('c3'), 'Bruno:GUILD_QUEST_CREATED,Inès:GUILD_QUEST_CREATED');

-- Nouvelles de quête : l'équipe publie, les participants qui voient le contenu reçoivent
INSERT INTO public.quest_updates (id, quest_id, author_id, title, is_draft)
VALUES (pg_temp.e('e1'), pg_temp.e('c1'), pg_temp.u(6), 'Point d''étape', false),
  (pg_temp.e('e2'), pg_temp.e('c1'), pg_temp.u(8), 'Mon avis', false),
  (pg_temp.e('e3'), pg_temp.e('c2'), pg_temp.u(1), 'Interne', false),
  (pg_temp.e('e4'), pg_temp.e('c1'), pg_temp.u(6), 'Brouillon', true),
  (pg_temp.e('e5'), pg_temp.e('c4'), pg_temp.u(6), 'Après clôture', false);
SELECT pg_temp.expect('l''équipe annonce sa nouvelle aux participants', pg_temp.call(6, 'notify_quest_update', 'e1'), '2');
SELECT pg_temp.expect('responsable et contributeur la reçoivent', pg_temp.got('e1'), 'Alice:QUEST_UPDATE,Hugo:QUEST_UPDATE');
SELECT pg_temp.expect('un contributeur n''annonce pas de nouvelle', pg_temp.call(8, 'notify_quest_update', 'e2'), '42501');
SELECT pg_temp.expect('quête cachée : seuls les participants qui la voient', pg_temp.call(1, 'notify_quest_update', 'e3'), '1');
SELECT pg_temp.expect('le contributeur ne voit pas la quête cachée', pg_temp.got('e3'), 'Farid:QUEST_UPDATE');
SELECT pg_temp.expect('un brouillon ne s''annonce pas', pg_temp.call(6, 'notify_quest_update', 'e4'), '42501');
SELECT pg_temp.expect('une quête clôturée n''accepte plus les annonces de l''équipe', pg_temp.call(6, 'notify_quest_update', 'e5'), '42501');

-- Propositions
INSERT INTO public.quest_proposals (id, quest_id, proposer_type, proposer_id, title)
VALUES (pg_temp.e('f1'), pg_temp.e('c1'), 'USER', pg_temp.u(3)::text, 'Atelier vélo'),
  (pg_temp.e('f2'), pg_temp.e('c2'), 'USER', pg_temp.u(3)::text, 'Sur la quête cachée');
SELECT pg_temp.expect('une autre personne n''annonce pas la proposition de Chloé', pg_temp.call(2, 'notify_quest_proposal', 'f1'), '42501');
SELECT pg_temp.expect('Chloé annonce sa proposition', pg_temp.call(3, 'notify_quest_proposal', 'f1'), '1');
SELECT pg_temp.expect('la créatrice de la quête la reçoit', pg_temp.got('f1'), 'Alice:QUEST_PROPOSAL_SUBMITTED');
SELECT pg_temp.expect('pas de proposition annoncée sur une quête qu''on ne voit pas', pg_temp.call(3, 'notify_quest_proposal', 'f2'), '42501');

-- Services
INSERT INTO public.services (id, title, owner_type, owner_id, provider_user_id, is_draft)
VALUES (pg_temp.e('11'), 'Accompagnement', 'USER', pg_temp.u(1)::text, pg_temp.u(1), false),
  (pg_temp.e('12'), 'Pas prêt', 'USER', pg_temp.u(1)::text, pg_temp.u(1), true);
SELECT pg_temp.expect('une autre personne n''annonce pas le service d''Alice', pg_temp.call(2, 'notify_service_created', '11'), '42501');
SELECT pg_temp.expect('Alice annonce son service à ses abonnés', pg_temp.call(1, 'notify_service_created', '11'), '1');
SELECT pg_temp.expect('David le reçoit', pg_temp.got('11'), 'David:FOLLOWED_USER_NEW_SERVICE');
SELECT pg_temp.expect('un brouillon de service ne s''annonce pas', pg_temp.call(1, 'notify_service_created', '12'), '42501');

-- Pods
INSERT INTO public.pods (id, name, creator_id) VALUES (pg_temp.e('21'), 'Pod de test', pg_temp.u(1));
INSERT INTO public.pod_members (pod_id, user_id, role) VALUES (pg_temp.e('21'), pg_temp.u(1), 'HOST'), (pg_temp.e('21'), pg_temp.u(7), 'MEMBER');
INSERT INTO public.unit_chat_threads (id, entity_type, entity_id)
VALUES (pg_temp.e('22'), 'POD', pg_temp.e('21')), (pg_temp.e('23'), 'GUILD', pg_temp.e('a1'));
INSERT INTO public.unit_chat_messages (id, thread_id, sender_type, sender_user_id, message_text)
VALUES (pg_temp.e('24'), pg_temp.e('22'), 'USER', pg_temp.u(7), 'Salut le pod'),
  (pg_temp.e('25'), pg_temp.e('22'), 'USER', pg_temp.u(3), 'Je m''invite'),
  (pg_temp.e('26'), pg_temp.e('23'), 'USER', pg_temp.u(1), 'Dans la guilde');
SELECT pg_temp.expect('une autre personne n''annonce pas le message de Gaëlle', pg_temp.call(1, 'notify_pod_message', '24'), '42501');
SELECT pg_temp.expect('Gaëlle prévient les autres membres du pod', pg_temp.call(7, 'notify_pod_message', '24'), '1');
SELECT pg_temp.expect('Alice le reçoit', pg_temp.got('24'), 'Alice:POD_MESSAGE');
SELECT pg_temp.expect('quelqu''un hors du pod ne le prévient pas', pg_temp.call(3, 'notify_pod_message', '25'), '42501');
SELECT pg_temp.expect('un message hors pod n''est pas un message de pod', pg_temp.call(1, 'notify_pod_message', '26'), '42501');

-- Votes
INSERT INTO public.decision_polls (id, created_by, entity_type, entity_id, question)
VALUES (pg_temp.e('31'), pg_temp.u(1), 'GUILD', pg_temp.e('a1')::text, 'On repeint le local ?');
INSERT INTO public.decision_poll_votes (id, poll_id, user_id, option_index) VALUES (pg_temp.e('32'), pg_temp.e('31'), pg_temp.u(2), 0);
SELECT pg_temp.expect('sans vote, pas d''annonce', pg_temp.call(3, 'notify_decision_vote', '31'), '42501');
SELECT pg_temp.expect('Bruno annonce son vote à la personne qui a ouvert la décision', pg_temp.call(2, 'notify_decision_vote', '31'), '1');
SELECT pg_temp.expect('Alice le reçoit, une fois par vote', pg_temp.got('32'), 'Alice:ENTITY_NEW_DECISION');
SELECT pg_temp.expect('le même vote ne s''annonce pas deux fois', pg_temp.call(2, 'notify_decision_vote', '31'), '0');

-- Plafonds : 30 par heure et par destinataire, 2 000 par heure et par expéditeur
INSERT INTO notifications (user_id, type, title, sender_user_id)
SELECT pg_temp.u(2), 'QUEST_UPDATE', 'Remplissage', pg_temp.u(1) FROM generate_series(1, 30);
INSERT INTO public.feed_posts (id, author_user_id, context_type, context_id, content, visibility)
VALUES (pg_temp.e('41'), pg_temp.u(1), 'GUILD', pg_temp.e('a1'), 'Encore', 'public'),
  (pg_temp.e('42'), pg_temp.u(1), 'GUILD', pg_temp.e('a1'), 'Toujours', 'public');
SELECT pg_temp.expect('Bruno, déjà à 30 cette heure, est sauté', pg_temp.call(1, 'notify_feed_post', '41'), '3');
SELECT pg_temp.expect('les autres reçoivent', pg_temp.got('41'),
  'David:FOLLOWED_USER_NEW_POST,Emma:FOLLOWED_ENTITY_NEW_POST,Inès:FOLLOWED_ENTITY_NEW_POST');
INSERT INTO notifications (user_id, type, title, sender_user_id)
SELECT gen_random_uuid(), 'QUEST_UPDATE', 'Remplissage', pg_temp.u(1)
FROM generate_series(1, 1999 - (SELECT count(*) FROM notifications WHERE sender_user_id = pg_temp.u(1) AND user_id <> pg_temp.u(1)
                                 AND created_at > now() - interval '1 hour')::int);
SELECT pg_temp.expect('à 1 999 envois dans l''heure, il n''en reste qu''un', pg_temp.call(1, 'notify_feed_post', '42'), '1');

-- La barrière générique est fermée
SELECT pg_temp.expect('send_notifications n''est plus appelable par un compte',
  pg_temp.ask(1, $q$SELECT (x->>'inserted') FROM public.send_notifications('[{"user_id":"f9600000-0000-4000-8000-000000000002","type":"FOLLOWED_USER_NEW_POST","title":"Faux"}]'::jsonb) AS x$q$),
  '42501');
SELECT pg_temp.expect('les fonctions d''écriture internes ne sont pas appelables',
  (SELECT string_agg(f, ',' ORDER BY f) FROM unnest(ARRAY['notification_broadcast(uuid,uuid[],text,text,jsonb,text,text,text,jsonb)',
     'notification_followers(text,uuid)', 'notification_members(text,uuid)']) f
   WHERE has_function_privilege('authenticated', 'public.' || f, 'EXECUTE')), NULL);

SELECT 'Tous les contrôles des diffusions sont passés' AS resultat;
ROLLBACK;
