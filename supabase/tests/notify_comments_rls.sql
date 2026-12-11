-- Notifications de commentaires, votes et mentions (20270113130000_notify_comments.sql,
-- 20270113180000_notify_comment_proposer.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/notify_comments_rls.sql
-- À lancer sur une base locale ou de préproduction. Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
-- 1 autrice · 2 admin de la guilde · 3 inconnu · 4 membre de la guilde · 5 abonné de la guilde
-- 6 créatrice de la quête · 7 personne qui a coupé les mentions
INSERT INTO auth.users (id, email, aud, role)
SELECT ('f9300000-0000-4000-8000-00000000000' || n)::uuid, 'c' || n || '@commentaires.test', 'authenticated', 'authenticated' FROM generate_series(1, 7) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@commentaires.test' ON CONFLICT DO NOTHING;
UPDATE public.profiles SET name = 'Alice' WHERE user_id = 'f9300000-0000-4000-8000-000000000001';
INSERT INTO public.guilds (id, name, created_by_user_id)
VALUES ('f9300000-0000-4000-8000-0000000000a1', 'Guilde de test (commentaires)', 'f9300000-0000-4000-8000-000000000002');
INSERT INTO public.guild_members (guild_id, user_id, role)
VALUES ('f9300000-0000-4000-8000-0000000000a1', 'f9300000-0000-4000-8000-000000000002', 'ADMIN'),
  ('f9300000-0000-4000-8000-0000000000a1', 'f9300000-0000-4000-8000-000000000004', 'MEMBER') ON CONFLICT DO NOTHING;
INSERT INTO public.follows (follower_id, target_type, target_id)
VALUES ('f9300000-0000-4000-8000-000000000005', 'GUILD', 'f9300000-0000-4000-8000-0000000000a1');
INSERT INTO public.quests (id, title, created_by_user_id)
VALUES ('f9300000-0000-4000-8000-0000000000a2', 'Quête de test (commentaires)', 'f9300000-0000-4000-8000-000000000006');
INSERT INTO public.notification_preferences (user_id)
SELECT 'f9300000-0000-4000-8000-000000000007' WHERE NOT EXISTS
  (SELECT 1 FROM public.notification_preferences WHERE user_id = 'f9300000-0000-4000-8000-000000000007');
UPDATE public.notification_preferences SET notify_mentions = false WHERE user_id = 'f9300000-0000-4000-8000-000000000007';

-- c1 : Alice commente la quête et mentionne 3, la quête, @membres de la guilde (sans en être admin) et 7.
INSERT INTO public.comments (id, author_id, target_type, target_id, content) VALUES
('f9300000-0000-4000-8000-0000000000c1', 'f9300000-0000-4000-8000-000000000001', 'QUEST', 'f9300000-0000-4000-8000-0000000000a2',
 'Bravo @[Bob](f9300000-0000-4000-8000-000000000003) et @[La quête](quest:f9300000-0000-4000-8000-0000000000a2) @[Tous](bulk:members:GUILD:f9300000-0000-4000-8000-0000000000a1) @[Zoé](f9300000-0000-4000-8000-000000000007)'),
-- c2 : l'admin de la guilde commente sa guilde et mentionne @membres et @abonnés.
('f9300000-0000-4000-8000-0000000000c2', 'f9300000-0000-4000-8000-000000000002', 'GUILD', 'f9300000-0000-4000-8000-0000000000a1',
 'Réunion jeudi @[Membres](bulk:members:GUILD:f9300000-0000-4000-8000-0000000000a1) @[Abonnés](bulk:followers:GUILD:f9300000-0000-4000-8000-0000000000a1)');
-- c3 : le membre 4 répond à c2 ; c4 : l'inconnu « répond » à c2 depuis un autre fil.
INSERT INTO public.comments (id, author_id, parent_id, target_type, target_id, content) VALUES
('f9300000-0000-4000-8000-0000000000c3', 'f9300000-0000-4000-8000-000000000004', 'f9300000-0000-4000-8000-0000000000c2', 'GUILD', 'f9300000-0000-4000-8000-0000000000a1', 'J''y serai'),
('f9300000-0000-4000-8000-0000000000c4', 'f9300000-0000-4000-8000-000000000003', 'f9300000-0000-4000-8000-0000000000c2', 'QUEST', 'f9300000-0000-4000-8000-0000000000a2', 'Hors fil');
-- c5 : un commentaire d'il y a une heure.
INSERT INTO public.comments (id, author_id, target_type, target_id, content, created_at) VALUES
('f9300000-0000-4000-8000-0000000000c5', 'f9300000-0000-4000-8000-000000000001', 'QUEST', 'f9300000-0000-4000-8000-0000000000a2', 'Ancien', now() - interval '1 hour');

CREATE FUNCTION pg_temp.ask(n int, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', format('{"sub":"f9300000-0000-4000-8000-00000000000%s","role":"authenticated"}', n), true);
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
-- La personne n appelle la fonction f sur l'objet de suffixe s ; rend le nombre de notifications écrites.
CREATE FUNCTION pg_temp.call(n int, f text, s text) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.ask(n, format($q$SELECT x->>'inserted' FROM public.%s('f9300000-0000-4000-8000-0000000000%s'::uuid) AS x$q$, f, s))
$$;
-- Types reçus par la personne r de la part d'une personne (les déclencheurs écrivent sans expéditeur),
-- triés par type : created_at est le même dans la transaction.
CREATE FUNCTION pg_temp.received(r int) RETURNS text LANGUAGE sql AS $$
  SELECT coalesce(string_agg(type, ',' ORDER BY type), '') FROM public.notifications
  WHERE user_id = ('f9300000-0000-4000-8000-00000000000' || r)::uuid AND sender_user_id IS NOT NULL
$$;

-- Droits
SELECT pg_temp.expect('un visiteur non connecté n''appelle pas notify_comment',
  (SELECT CASE WHEN has_function_privilege('anon', 'public.notify_comment(uuid)', 'EXECUTE') THEN 'oui' ELSE 'non' END), 'non');
SELECT pg_temp.expect('l''écriture partagée n''est pas appelable directement',
  (SELECT CASE WHEN has_function_privilege('authenticated', 'public.notification_write(uuid,uuid,text,text,jsonb,text,text,text,jsonb)', 'EXECUTE') THEN 'oui' ELSE 'non' END), 'non');

-- Un commentaire : seule son autrice l'annonce, dans les 15 minutes
SELECT pg_temp.expect('un inconnu n''annonce pas le commentaire d''Alice', pg_temp.call(3, 'notify_comment', 'c1'), '42501');
SELECT pg_temp.expect('un vieux commentaire ne s''annonce plus', pg_temp.call(1, 'notify_comment', 'c5'), 'Comment too old to announce');
SELECT pg_temp.expect('Alice annonce c1 : créatrice de la quête (commentaire + mention de la quête), Bob mentionné',
  pg_temp.call(1, 'notify_comment', 'c1'), '3');
SELECT pg_temp.expect('la créatrice de la quête reçoit le commentaire et la mention de sa quête', pg_temp.received(6), 'COMMENT,ENTITY_MENTIONED_IN_COMMENT');
SELECT pg_temp.expect('Bob reçoit sa mention', pg_temp.received(3), 'USER_MENTIONED_IN_COMMENT');
SELECT pg_temp.expect('@membres sans parler pour la guilde : ses membres ne reçoivent rien', pg_temp.received(4), '');
SELECT pg_temp.expect('qui a coupé les mentions ne reçoit rien', pg_temp.received(7), '');
SELECT pg_temp.expect('le texte est la clé traduisible avec son repli français',
  (SELECT title || ' | ' || body || ' | ' || (data->'i18n'->>'key') || ' | ' || sender_user_id::text FROM notifications
   WHERE user_id = 'f9300000-0000-4000-8000-000000000003'),
  'On vous a mentionné·e | Alice vous a mentionné·e : « Bravo @Bob et @La quête @Tous @Zoé » | mentioned | f9300000-0000-4000-8000-000000000001');
SELECT pg_temp.expect('la mention est enregistrée par la base',
  (SELECT count(*)::text FROM comment_mentions WHERE comment_id = 'f9300000-0000-4000-8000-0000000000c1' AND mentioned_user_id = 'f9300000-0000-4000-8000-000000000003'), '1');
SELECT pg_temp.expect('annoncer deux fois le même commentaire ne renvoie rien', pg_temp.call(1, 'notify_comment', 'c1'), '0');

-- @membres / @abonnés : l'admin de la guilde parle pour elle
SELECT pg_temp.expect('l''admin annonce c2 : son membre et son abonné', pg_temp.call(2, 'notify_comment', 'c2'), '2');
SELECT pg_temp.expect('le membre reçoit @membres', pg_temp.received(4), 'BULK_MENTION_MEMBERS');
SELECT pg_temp.expect('l''abonné reçoit @abonnés', pg_temp.received(5), 'BULK_MENTION_FOLLOWERS');

-- Réponses : l'auteur du commentaire parent, dans le même fil seulement
SELECT pg_temp.expect('le membre répond à l''admin : commentaire sur sa guilde + réponse', pg_temp.call(4, 'notify_comment', 'c3'), '2');
SELECT pg_temp.expect('l''admin reçoit les deux', pg_temp.received(2), 'COMMENT,COMMENT_REPLY');
SELECT pg_temp.expect('la réponse a sa clé et son texte',
  (SELECT body || ' | ' || (data->'i18n'->>'key') FROM notifications WHERE user_id = 'f9300000-0000-4000-8000-000000000002' AND type = 'COMMENT_REPLY'),
  'c4 a répondu : « J''y serai » | commentReply');
SELECT pg_temp.expect('un parent pris dans un autre fil ne donne pas de réponse', pg_temp.call(3, 'notify_comment', 'c4'), '1');
SELECT pg_temp.expect('l''admin n''a rien reçu de plus', pg_temp.received(2), 'COMMENT,COMMENT_REPLY');

-- Proposition de quête : quest_proposals.proposer_id est en texte ; le propriétaire est trouvé quand même
INSERT INTO public.quest_proposals (id, quest_id, proposer_type, proposer_id, title)
VALUES ('f9300000-0000-4000-8000-0000000000b1', 'f9300000-0000-4000-8000-0000000000a2', 'USER', 'f9300000-0000-4000-8000-000000000003', 'Atelier');
INSERT INTO public.comments (id, author_id, target_type, target_id, content) VALUES
('f9300000-0000-4000-8000-0000000000c6', 'f9300000-0000-4000-8000-000000000001', 'QUEST_PROPOSAL', 'f9300000-0000-4000-8000-0000000000b1', 'Bonne idée');
SELECT pg_temp.expect('Alice commente la proposition de Bob : Bob est prévenu', pg_temp.call(1, 'notify_comment', 'c6'), '1');
SELECT pg_temp.expect('Bob reçoit le commentaire',
  (SELECT count(*)::text FROM notifications WHERE user_id = 'f9300000-0000-4000-8000-000000000003' AND type = 'COMMENT' AND data->>'commentId' = 'f9300000-0000-4000-8000-0000000000c6'), '1');

-- Votes : seulement avec le vote enregistré, une fois par 24 heures
SELECT pg_temp.expect('sans vote, rien à annoncer', pg_temp.call(3, 'notify_comment_upvote', 'c1'), '42501');
INSERT INTO public.comment_upvotes (comment_id, user_id) VALUES ('f9300000-0000-4000-8000-0000000000c1', 'f9300000-0000-4000-8000-000000000003');
SELECT pg_temp.expect('avec son vote, Bob prévient Alice', pg_temp.call(3, 'notify_comment_upvote', 'c1'), '1');
SELECT pg_temp.expect('Alice reçoit le vote', pg_temp.received(1), 'UPVOTE');
SELECT pg_temp.expect('un second vote dans les 24 heures ne renvoie rien', pg_temp.call(3, 'notify_comment_upvote', 'c1'), '0');
INSERT INTO public.feed_posts (id, author_user_id, content)
VALUES ('f9300000-0000-4000-8000-0000000000d1', 'f9300000-0000-4000-8000-000000000001', 'Ma publication');
SELECT pg_temp.expect('sans vote sur la publication, rien à annoncer', pg_temp.call(4, 'notify_post_upvote', 'd1'), '42501');
INSERT INTO public.post_upvotes (post_id, user_id) VALUES ('f9300000-0000-4000-8000-0000000000d1', 'f9300000-0000-4000-8000-000000000004');
SELECT pg_temp.expect('avec son vote, le membre prévient l''autrice', pg_temp.call(4, 'notify_post_upvote', 'd1'), '1');
SELECT pg_temp.expect('une fois par 24 heures', pg_temp.call(4, 'notify_post_upvote', 'd1'), '0');

-- Discussion d'unité : seul l'auteur du message annonce ses mentions
INSERT INTO public.unit_chat_threads (id, entity_type, entity_id)
VALUES ('f9300000-0000-4000-8000-0000000000e1', 'GUILD', 'f9300000-0000-4000-8000-0000000000a1');
INSERT INTO public.unit_chat_messages (id, thread_id, sender_type, sender_user_id, message_text)
VALUES ('f9300000-0000-4000-8000-0000000000e2', 'f9300000-0000-4000-8000-0000000000e1', 'USER', 'f9300000-0000-4000-8000-000000000004',
        'Tu viens @[Alice](f9300000-0000-4000-8000-000000000001) ?');
SELECT pg_temp.expect('un autre n''annonce pas le message du membre', pg_temp.call(3, 'notify_chat_mentions', 'e2'), '42501');
SELECT pg_temp.expect('le membre annonce sa mention d''Alice', pg_temp.call(4, 'notify_chat_mentions', 'e2'), '1');

-- La barrière générique ne laisse plus passer ces types ni ces liens
SELECT pg_temp.expect('send_notifications refuse les commentaires',
  pg_temp.ask(3, $q$SELECT (x->>'inserted') FROM public.send_notifications('[{"user_id":"f9300000-0000-4000-8000-000000000001","type":"COMMENT","title":"Faux"}]'::jsonb) AS x$q$),
  'Notification type COMMENT cannot be sent from the app');
SELECT pg_temp.expect('un vote ne relie plus deux personnes pour les autres types',
  pg_temp.ask(3, $q$SELECT (x->>'inserted') || '/' || (x->>'refused') FROM public.send_notifications('[{"user_id":"f9300000-0000-4000-8000-000000000001","type":"ENTITY_NEW_DECISION","title":"Hameçon","related_entity_id":"f9300000-0000-4000-8000-0000000000c1"}]'::jsonb) AS x$q$),
  '0/1');

SELECT 'Tous les contrôles des notifications de commentaires sont passés' AS resultat;
ROLLBACK;
