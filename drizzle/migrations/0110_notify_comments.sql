-- Notifications de commentaires, votes et mentions : preuve exacte au lieu du lien générique.
--
-- Deuxième lot thématique après la barrière send_notifications (décision de PA du
-- 2026-12-11 ; le premier était notify_booking). Jusqu'ici les écrans choisissaient
-- eux-mêmes destinataires et textes, et notification_link_ok laissait passer un
-- commentaire, une réponse, un vote ou une mention dès que les deux personnes
-- partageaient une entité, un abonnement ou une ligne de vote/mention que
-- l'expéditeur avait lui-même écrite. Désormais tout part de la ligne d'action :
--   - notify_comment(commentaire) : l'auteur, dans les 15 minutes, prévient le
--     responsable de ce qu'il commente, l'auteur du commentaire auquel il répond,
--     les personnes et structures mentionnées dans le texte, et les membres ou
--     abonnés d'une entité (@membres / @abonnés) seulement s'il parle pour elle
--     (admin de la guilde, de l'organisation ou de la quête, hôte du pod, ou
--     lui-même) : c'est la règle de notify-fan-out pour toute diffusion (décision de PA
--     du 2026-12-11 : un simple membre ne prévient plus toute la guilde par @membres) ;
--   - notify_chat_mentions(message) : mentions d'un message de discussion d'unité ;
--   - notify_comment_upvote / notify_post_upvote : seulement avec le vote enregistré,
--     une fois par 24 heures et par contenu ;
--   - les mentions sont lues dans le texte enregistré (20 personnes, 10 structures au
--     plus) ; comment_mentions est écrit ici, plus par le navigateur ;
--   - textes : mêmes clés notif.* et paramètres (data.i18n) qu'avant, repli en français ;
--     la réponse à un commentaire reçoit sa clé (notif.commentReply), comme les autres ;
--   - plafonds de la barrière (2 000 par heure et par expéditeur, 30 par heure vers une
--     même personne) et une seule notification par action, contenu et destinataire.
-- Ces huit types sortent de notification_client_types(), et les votes, réponses et
-- mentions ne relient plus deux personnes dans notification_link_ok.

-- Textes de repli (français) des clés notif.* de ce lot ; src/i18n/fr.json fait foi.
CREATE OR REPLACE FUNCTION public.notification_fr_text(p_key text, p_params jsonb, OUT title text, OUT body text)
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE kv record;
BEGIN
  SELECT v.ti, v.bo INTO title, body FROM (VALUES
    ('comment', 'Nouveau commentaire', '{{actor}} a commenté : « {{snippet}} »'),
    ('commentGuild', 'Nouveau commentaire', '{{actor}} a commenté votre guilde : « {{snippet}} »'),
    ('commentReply', 'Quelqu''un a répondu à votre commentaire', '{{actor}} a répondu : « {{snippet}} »'),
    ('commentUpvoted', 'Commentaire apprécié', '{{actor}} a voté pour votre commentaire : « {{snippet}} »'),
    ('postUpvoted', 'Votre publication plaît', '{{actor}} a voté pour votre publication'),
    ('mentioned', 'On vous a mentionné·e', '{{actor}} vous a mentionné·e : « {{snippet}} »'),
    ('entityMentioned', 'Votre structure a été mentionnée', '{{actor}} a mentionné {{entities}} : « {{snippet}} »'),
    ('mentionMembers', 'Tous les membres ont été mentionnés', '{{actor}} a mentionné @membres : « {{snippet}} »'),
    ('mentionFollowers', 'Tous les abonné·es ont été mentionné·es', '{{actor}} a mentionné @abonnés : « {{snippet}} »')
  ) AS v(k, ti, bo) WHERE v.k = p_key;
  IF title IS NULL THEN RAISE EXCEPTION 'Unknown notification text %', p_key; END IF;
  FOR kv IN SELECT e.key, e.value FROM jsonb_each_text(coalesce(p_params, '{}'::jsonb)) e LOOP
    title := replace(title, '{{' || kv.key || '}}', coalesce(kv.value, ''));
    body := replace(body, '{{' || kv.key || '}}', coalesce(kv.value, ''));
  END LOOP;
END $$;

-- Texte lisible d'un contenu : « @[Nom](id) » devient « @Nom », coupé à p_len caractères
-- (avec « … » si p_ellipsis, comme les écrans le faisaient pour les mentions).
CREATE OR REPLACE FUNCTION public.notification_snippet(p_text text, p_len int, p_ellipsis boolean DEFAULT false)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN p_ellipsis AND length(s) > p_len THEN left(s, p_len - 3) || '…' ELSE left(s, p_len) END
  FROM (SELECT regexp_replace(coalesce(p_text, ''), '@\[([^]]+)\]\([^)]+\)', '@\1', 'g') AS s) x
$$;

-- Page de ce qui est commenté ou mentionné (buildNotifDeepLink des écrans).
CREATE OR REPLACE FUNCTION public.notification_target_link(p_type text, p_id text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN public.notification_uuid(p_id) IS NULL THEN '/notifications' ELSE CASE upper(coalesce(p_type, ''))
    WHEN 'QUEST' THEN '/quests/' || p_id
    WHEN 'QUEST_UPDATE' THEN '/quests/' || p_id
    WHEN 'SERVICE' THEN '/services/' || p_id
    WHEN 'GUILD' THEN '/guilds/' || p_id
    WHEN 'POD' THEN '/pods/' || p_id
    WHEN 'COMPANY' THEN '/companies/' || p_id
    WHEN 'COURSE' THEN '/courses/' || p_id
    WHEN 'USER' THEN '/users/' || p_id
    WHEN 'GUILD_EVENT' THEN '/events/' || p_id
    WHEN 'TERRITORY' THEN '/territories/' || p_id
    WHEN 'FEED_POST' THEN '/feed?post=' || p_id
    WHEN 'ACHIEVEMENT' THEN '/me/milestones'
    ELSE '/notifications' END END
$$;

-- Écrit une notification prouvée par l'appelant : plafonds de la barrière, une seule fois
-- par source (data.sourceId), texte traduisible (data.i18n) avec repli français.
CREATE OR REPLACE FUNCTION public.notification_write(
  p_sender uuid, p_user uuid, p_type text, p_key text, p_params jsonb,
  p_rel_type text, p_rel_id text, p_link text, p_data jsonb DEFAULT '{}'::jsonb)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_text record;
BEGIN
  IF p_sender IS NULL OR p_user IS NULL OR p_user = p_sender THEN RETURN false; END IF;
  IF NOT EXISTS (SELECT 1 FROM profiles WHERE user_id = p_user) THEN RETURN false; END IF;
  IF p_data ? 'sourceId' AND EXISTS (SELECT 1 FROM notifications WHERE user_id = p_user AND type = p_type
       AND sender_user_id = p_sender AND data->>'sourceId' = p_data->>'sourceId') THEN RETURN false; END IF;
  IF (SELECT count(*) FROM notifications WHERE user_id = p_user AND sender_user_id = p_sender
        AND created_at > now() - interval '1 hour') >= 30 THEN RETURN false; END IF;
  IF (SELECT count(*) FROM notifications WHERE sender_user_id = p_sender AND user_id <> p_sender
        AND created_at > now() - interval '1 hour') >= 2000 THEN RETURN false; END IF;
  SELECT * INTO v_text FROM public.notification_fr_text(p_key, p_params);
  INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id, deep_link_url, data, sender_user_id)
  VALUES (p_user, p_type, v_text.title, nullif(v_text.body, ''), p_rel_type, p_rel_id, p_link,
          coalesce(p_data, '{}'::jsonb) || jsonb_build_object('i18n', jsonb_build_object('key', p_key, 'params', p_params)),
          p_sender);
  RETURN true;
END $$;

-- Jetons « @[Nom](réf) » d'un texte : réf = uuid (personne), type:id (structure)
-- ou bulk:members|followers:TYPE:id (@membres / @abonnés), comme MentionTextarea.
CREATE OR REPLACE FUNCTION public.notification_parse_mentions(p_text text)
RETURNS TABLE (name text, ref text, kind text, etype text, eid text, ord bigint)
LANGUAGE sql IMMUTABLE AS $$
  SELECT m[1], m[2],
    CASE WHEN m[2] LIKE 'bulk:%' THEN 'bulk'
         WHEN position(':' IN m[2]) > 0
              AND split_part(m[2], ':', 1) IN ('guild', 'company', 'quest', 'service', 'course', 'event', 'territory', 'pod') THEN 'entity'
         ELSE 'user' END,
    CASE WHEN m[2] LIKE 'bulk:%' THEN split_part(m[2], ':', 3) ELSE split_part(m[2], ':', 1) END,
    CASE WHEN m[2] LIKE 'bulk:%' THEN split_part(m[2], ':', 4)
         WHEN position(':' IN m[2]) > 0 THEN substr(m[2], position(':' IN m[2]) + 1) ELSE m[2] END,
    n
  FROM regexp_matches(coalesce(p_text, ''), '@\[([^]]+)\]\(([^)]+)\)', 'g') WITH ORDINALITY AS x(m, n)
$$;

-- Mentions d'un texte que l'appelant vient d'écrire (commentaire ou message d'unité).
-- Rend le nombre de notifications écrites.
CREATE OR REPLACE FUNCTION public.notification_send_mentions(
  p_sender uuid, p_actor text, p_content text, p_source_id uuid, p_is_comment boolean,
  p_target_type text, p_target_id text, p_with_bulk boolean)
RETURNS int LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_link text := public.notification_target_link(p_target_type, p_target_id);
  v_snip80 text := public.notification_snippet(p_content, 80, true);
  v_snip60 text := public.notification_snippet(p_content, 60, true);
  v_data jsonb := jsonb_build_object('sourceId', p_source_id);
  v_entities text;
  v_n int := 0;
  r record;
BEGIN
  -- Personnes mentionnées (20 au plus), selon leurs préférences de mentions.
  FOR r IN
    SELECT DISTINCT u.uid FROM (
      SELECT public.notification_uuid(ref) AS uid FROM public.notification_parse_mentions(p_content) WHERE kind = 'user') u
    WHERE u.uid IS NOT NULL AND u.uid <> p_sender
      AND NOT EXISTS (SELECT 1 FROM notification_preferences np WHERE np.user_id = u.uid
                      AND (np.notify_mentions = false OR np.channel_in_app_enabled = false))
    LIMIT 20
  LOOP
    IF p_is_comment AND NOT EXISTS (SELECT 1 FROM comment_mentions WHERE comment_id = p_source_id AND mentioned_user_id = r.uid)
       AND EXISTS (SELECT 1 FROM profiles WHERE user_id = r.uid) THEN
      INSERT INTO comment_mentions (comment_id, mentioned_user_id) VALUES (p_source_id, r.uid);
    END IF;
    IF public.notification_write(p_sender, r.uid, 'USER_MENTIONED_IN_COMMENT', 'mentioned',
         jsonb_build_object('actor', p_actor, 'snippet', v_snip80), p_target_type, p_target_id, v_link, v_data) THEN
      v_n := v_n + 1;
    END IF;
  END LOOP;

  -- Structures mentionnées (10 au plus) : leurs admins.
  SELECT string_agg(name, ', ') INTO v_entities FROM (SELECT name FROM public.notification_parse_mentions(p_content) WHERE kind = 'entity' ORDER BY ord LIMIT 10) e;
  FOR r IN
    SELECT DISTINCT ON (a.uid) a.uid, a.etype, a.eid FROM (
      SELECT gm.user_id AS uid, 'GUILD' AS etype, gm.guild_id::text AS eid, e.ord
        FROM (SELECT eid, ord FROM public.notification_parse_mentions(p_content) WHERE kind = 'entity' AND etype = 'guild' LIMIT 10) e
        JOIN guild_members gm ON gm.guild_id = public.notification_uuid(e.eid) AND upper(gm.role::text) = 'ADMIN'
      UNION ALL
      SELECT cm.user_id, 'COMPANY', cm.company_id::text, e.ord
        FROM (SELECT eid, ord FROM public.notification_parse_mentions(p_content) WHERE kind = 'entity' AND etype = 'company' LIMIT 10) e
        JOIN company_members cm ON cm.company_id = public.notification_uuid(e.eid) AND upper(cm.role::text) IN ('ADMIN', 'OWNER')
      UNION ALL
      SELECT q.created_by_user_id, 'QUEST', q.id::text, e.ord
        FROM (SELECT eid, ord FROM public.notification_parse_mentions(p_content) WHERE kind = 'entity' AND etype = 'quest' LIMIT 10) e
        JOIN quests q ON q.id = public.notification_uuid(e.eid)
    ) a
    WHERE a.uid IS NOT NULL AND a.uid <> p_sender
    ORDER BY a.uid, a.ord
  LOOP
    IF public.notification_write(p_sender, r.uid, 'ENTITY_MENTIONED_IN_COMMENT', 'entityMentioned',
         jsonb_build_object('actor', p_actor, 'entities', coalesce(v_entities, ''), 'snippet', v_snip80),
         r.etype, r.eid, v_link, v_data) THEN
      v_n := v_n + 1;
    END IF;
  END LOOP;

  -- @membres / @abonnés : seulement qui parle pour l'entité (règle de notify-fan-out), 500 au plus.
  IF p_with_bulk THEN
    FOR r IN
      SELECT DISTINCT ON (t.uid) t.uid, t.kind FROM (
        SELECT x.uid, b.mtype AS kind, b.ord FROM (
          SELECT split_part(ref, ':', 2) AS mtype, upper(etype) AS etype, public.notification_uuid(eid) AS eid, ord
          FROM public.notification_parse_mentions(p_content) WHERE kind = 'bulk' AND array_length(string_to_array(ref, ':'), 1) = 4
        ) b
        CROSS JOIN LATERAL (
          SELECT gm.user_id AS uid FROM guild_members gm WHERE b.mtype = 'members' AND b.etype = 'GUILD' AND gm.guild_id = b.eid
          UNION SELECT cm.user_id FROM company_members cm WHERE b.mtype = 'members' AND b.etype = 'COMPANY' AND cm.company_id = b.eid
          UNION SELECT qp.user_id FROM quest_participants qp WHERE b.mtype = 'members' AND b.etype = 'QUEST' AND qp.quest_id = b.eid
          UNION SELECT pm.user_id FROM pod_members pm WHERE b.mtype = 'members' AND b.etype = 'POD' AND pm.pod_id = b.eid
          UNION SELECT f.follower_id FROM follows f WHERE b.mtype = 'followers' AND upper(f.target_type) = b.etype AND f.target_id = b.eid::text
          LIMIT 500
        ) x
        WHERE b.eid IS NOT NULL AND b.mtype IN ('members', 'followers')
          AND CASE WHEN b.etype = 'USER' THEN b.eid = p_sender
                   ELSE coalesce(public.notification_entity_admin(b.etype, b.eid, p_sender), false) END
      ) t
      WHERE t.uid IS NOT NULL AND t.uid <> p_sender
      ORDER BY t.uid, t.ord
      LIMIT 500
    LOOP
      IF public.notification_write(p_sender, r.uid,
           CASE r.kind WHEN 'members' THEN 'BULK_MENTION_MEMBERS' ELSE 'BULK_MENTION_FOLLOWERS' END,
           CASE r.kind WHEN 'members' THEN 'mentionMembers' ELSE 'mentionFollowers' END,
           jsonb_build_object('actor', p_actor, 'snippet', v_snip60), p_target_type, p_target_id, v_link, v_data) THEN
        v_n := v_n + 1;
      END IF;
    END LOOP;
  END IF;

  RETURN v_n;
END $$;

-- Nom affiché de l'appelant dans les textes (comme resolveActorName).
CREATE OR REPLACE FUNCTION public.notification_actor_name(p_user uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce((SELECT nullif(btrim(name), '') FROM profiles WHERE user_id = p_user), 'Someone')
$$;

-- Un commentaire que l'appelant vient d'écrire.
CREATE OR REPLACE FUNCTION public.notify_comment(p_comment_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  c comments%ROWTYPE;
  v_tid uuid;
  v_type text;
  v_actor text;
  v_snip text;
  v_link text;
  v_owner uuid;
  v_parent uuid;
  v_n int := 0;
  r record;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Sign in to send notifications' USING ERRCODE = '42501'; END IF;
  SELECT * INTO c FROM comments WHERE id = p_comment_id AND coalesce(is_deleted, false) = false;
  IF NOT FOUND OR c.author_id IS DISTINCT FROM v_caller THEN
    RAISE EXCEPTION 'Not allowed to announce this comment' USING ERRCODE = '42501';
  END IF;
  IF c.created_at < now() - interval '15 minutes' THEN
    RAISE EXCEPTION 'Comment too old to announce' USING ERRCODE = '22023';
  END IF;

  v_type := upper(coalesce(c.target_type, ''));
  v_tid := public.notification_uuid(c.target_id);
  v_actor := public.notification_actor_name(v_caller);
  v_snip := public.notification_snippet(c.content, 60);
  v_link := public.notification_target_link(c.target_type, c.target_id);

  -- Le responsable de ce qui est commenté.
  IF v_tid IS NOT NULL AND v_type = 'GUILD' THEN
    FOR r IN SELECT user_id FROM guild_members WHERE guild_id = v_tid AND upper(role::text) = 'ADMIN' LIMIT 10 LOOP
      IF public.notification_write(v_caller, r.user_id, 'COMMENT', 'commentGuild',
           jsonb_build_object('actor', v_actor, 'snippet', v_snip), c.target_type, c.id::text, v_link,
           jsonb_build_object('targetType', c.target_type, 'targetId', c.target_id, 'commentId', c.id, 'sourceId', c.id)) THEN
        v_n := v_n + 1;
      END IF;
    END LOOP;
  ELSIF v_tid IS NOT NULL AND v_type = 'COMPANY' THEN
    FOR r IN SELECT user_id FROM company_members WHERE company_id = v_tid AND upper(role::text) IN ('ADMIN', 'OWNER') LIMIT 10 LOOP
      IF public.notification_write(v_caller, r.user_id, 'COMMENT', 'comment',
           jsonb_build_object('actor', v_actor, 'snippet', v_snip), 'COMPANY', c.target_id, v_link,
           jsonb_build_object('targetType', c.target_type, 'targetId', c.target_id, 'commentId', c.id, 'sourceId', c.id)) THEN
        v_n := v_n + 1;
      END IF;
    END LOOP;
  ELSIF v_tid IS NOT NULL THEN
    v_owner := CASE v_type
      WHEN 'QUEST' THEN (SELECT created_by_user_id FROM quests WHERE id = v_tid)
      WHEN 'POD' THEN (SELECT user_id FROM pod_members WHERE pod_id = v_tid AND upper(role::text) = 'HOST' LIMIT 1)
      WHEN 'GUILD_EVENT' THEN (SELECT created_by_user_id FROM guild_events WHERE id = v_tid)
      WHEN 'EVENT' THEN (SELECT created_by_user_id FROM guild_events WHERE id = v_tid)
      WHEN 'SERVICE' THEN (SELECT provider_user_id FROM services WHERE id = v_tid)
      WHEN 'COURSE' THEN (SELECT owner_user_id FROM courses WHERE id = v_tid)
      WHEN 'FEED_POST' THEN (SELECT author_user_id FROM feed_posts WHERE id = v_tid)
      WHEN 'USER' THEN v_tid
      WHEN 'QUEST_UPDATE' THEN (SELECT author_id FROM quest_updates WHERE id = v_tid)
      WHEN 'ACHIEVEMENT' THEN (SELECT user_id FROM achievements WHERE id = v_tid)
      WHEN 'QUEST_PROPOSAL' THEN (SELECT proposer_id FROM quest_proposals WHERE id = v_tid)
    END;
    IF public.notification_write(v_caller, v_owner, 'COMMENT', 'comment',
         jsonb_build_object('actor', v_actor, 'snippet', v_snip), c.target_type, c.id::text, v_link,
         jsonb_build_object('targetType', c.target_type, 'targetId', c.target_id, 'commentId', c.id, 'sourceId', c.id)) THEN
      v_n := v_n + 1;
    END IF;
  END IF;

  -- L'auteur du commentaire auquel il répond (même fil).
  IF c.parent_id IS NOT NULL THEN
    SELECT author_id INTO v_parent FROM comments
      WHERE id = c.parent_id AND target_type = c.target_type AND target_id = c.target_id;
    IF public.notification_write(v_caller, v_parent, 'COMMENT_REPLY', 'commentReply',
         jsonb_build_object('actor', v_actor, 'snippet', v_snip), c.target_type, c.id::text, v_link,
         jsonb_build_object('commentId', c.id, 'sourceId', c.id)) THEN
      v_n := v_n + 1;
    END IF;
  END IF;

  v_n := v_n + public.notification_send_mentions(v_caller, v_actor, c.content, c.id, true, c.target_type, c.target_id, true);
  RETURN jsonb_build_object('inserted', v_n);
END $$;

-- Un message de discussion d'unité que l'appelant vient d'écrire : ses mentions.
CREATE OR REPLACE FUNCTION public.notify_chat_mentions(p_message_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  m unit_chat_messages%ROWTYPE;
  t unit_chat_threads%ROWTYPE;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Sign in to send notifications' USING ERRCODE = '42501'; END IF;
  SELECT * INTO m FROM unit_chat_messages WHERE id = p_message_id;
  IF NOT FOUND OR m.sender_user_id IS DISTINCT FROM v_caller THEN
    RAISE EXCEPTION 'Not allowed to announce this message' USING ERRCODE = '42501';
  END IF;
  IF m.created_at < now() - interval '15 minutes' THEN
    RAISE EXCEPTION 'Message too old to announce' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO t FROM unit_chat_threads WHERE id = m.thread_id;
  RETURN jsonb_build_object('inserted', public.notification_send_mentions(
    v_caller, public.notification_actor_name(v_caller), m.message_text, m.id, false, t.entity_type, t.entity_id::text, false));
END $$;

-- Un vote de l'appelant sur un commentaire : son auteur, une fois par 24 heures.
CREATE OR REPLACE FUNCTION public.notify_comment_upvote(p_comment_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  c comments%ROWTYPE;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Sign in to send notifications' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM comment_upvotes WHERE comment_id = p_comment_id AND user_id = v_caller) THEN
    RAISE EXCEPTION 'No upvote to announce' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO c FROM comments WHERE id = p_comment_id AND coalesce(is_deleted, false) = false;
  IF NOT FOUND OR EXISTS (SELECT 1 FROM notifications WHERE user_id = c.author_id AND type = 'UPVOTE'
       AND related_entity_id = c.id::text AND created_at > now() - interval '24 hours') THEN
    RETURN jsonb_build_object('inserted', 0);
  END IF;
  RETURN jsonb_build_object('inserted', CASE WHEN public.notification_write(v_caller, c.author_id, 'UPVOTE', 'commentUpvoted',
    jsonb_build_object('actor', public.notification_actor_name(v_caller), 'snippet', public.notification_snippet(c.content, 60)),
    'COMMENT', c.id::text, '/notifications') THEN 1 ELSE 0 END);
END $$;

-- Un vote de l'appelant sur une publication : son auteur, une fois par 24 heures.
CREATE OR REPLACE FUNCTION public.notify_post_upvote(p_post_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_author uuid;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Sign in to send notifications' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM post_upvotes WHERE post_id = p_post_id AND user_id = v_caller) THEN
    RAISE EXCEPTION 'No upvote to announce' USING ERRCODE = '42501';
  END IF;
  SELECT author_user_id INTO v_author FROM feed_posts WHERE id = p_post_id AND coalesce(is_deleted, false) = false;
  IF v_author IS NULL OR EXISTS (SELECT 1 FROM notifications WHERE user_id = v_author AND type = 'POST_UPVOTED'
       AND related_entity_id = p_post_id::text AND created_at > now() - interval '24 hours') THEN
    RETURN jsonb_build_object('inserted', 0);
  END IF;
  RETURN jsonb_build_object('inserted', CASE WHEN public.notification_write(v_caller, v_author, 'POST_UPVOTED', 'postUpvoted',
    jsonb_build_object('actor', public.notification_actor_name(v_caller)),
    'FEED_POST', p_post_id::text, '/feed?post=' || p_post_id) THEN 1 ELSE 0 END);
END $$;

REVOKE ALL ON FUNCTION public.notification_write(uuid, uuid, text, text, jsonb, text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notification_send_mentions(uuid, text, text, uuid, boolean, text, text, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notification_actor_name(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_comment(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.notify_chat_mentions(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.notify_comment_upvote(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.notify_post_upvote(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notify_comment(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.notify_chat_mentions(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.notify_comment_upvote(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.notify_post_upvote(uuid) TO authenticated;

-- Les écrans n'envoient plus ces huit types par send_notifications.
CREATE OR REPLACE FUNCTION public.notification_client_types()
RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
  SELECT ARRAY[
    -- suivis
    'FOLLOWER_NEW',
    'FOLLOWED_USER_NEW_POST', 'FOLLOWED_ENTITY_NEW_POST', 'FOLLOWED_USER_NEW_SERVICE', 'FOLLOWED_USER_NEW_COURSE',
    -- guildes, organisations, pods
    'GUILD_MEMBER_ADDED', 'GUILD_ROLE_CHANGED', 'GUILD_MEMBERSHIP_INVITE', 'UNIT_CO_HOST_CHANGED',
    'UNIT_NEW_GUILD_JOIN_REQUEST', 'UNIT_NEW_POD_JOIN_REQUEST', 'APPLICATION_APPROVED', 'APPLICATION_REJECTED',
    'USER_INVITED_TO_UNIT', 'UNIT_PARTNERSHIP_ACCEPTED', 'POD_MESSAGE', 'ENTITY_NEW_DECISION',
    -- quêtes
    'QUEST_UPDATE', 'QUEST_CREATED', 'GUILD_QUEST_CREATED', 'QUEST_PROPOSAL_SUBMITTED', 'QUEST_FUNDED_CREDITS',
    'CONTRIBUTION_LOGGED', 'value_pie_ready', 'contract_signature_request', 'contract_declined', 'amendment_proposed',
    'quest_distribution', 'ocu_exit', 'campaign_threshold', 'campaign_auto_dispatch',
    -- soi-même
    'milestone_completed'
  ] || public.notification_report_types()
$$;
-- Plus de lien générique par vote, réponse ou mention : notify_comment et les votes en font la preuve.
CREATE OR REPLACE FUNCTION public.notification_link_ok(
  p_sender uuid, p_recipient uuid, p_type text, p_rel_type text, p_rel_id text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_rel uuid := public.notification_uuid(p_rel_id);
  v_rel_type text := upper(coalesce(p_rel_type, ''));
BEGIN
  IF p_sender IS NULL OR p_recipient IS NULL THEN RETURN false; END IF;
  IF p_sender = p_recipient THEN RETURN true; END IF;

  -- Signalements : seulement vers les admins de la plateforme, et rien d'autre vers eux à ce titre.
  IF p_type = ANY (public.notification_report_types()) THEN
    RETURN EXISTS (SELECT 1 FROM user_roles WHERE user_id = p_recipient AND role::text IN ('admin', 'superadmin'));
  END IF;

  -- Nouvel abonné : la personne qu'on vient de suivre.
  IF p_type = 'FOLLOWER_NEW' THEN
    RETURN EXISTS (SELECT 1 FROM follows WHERE follower_id = p_sender AND target_type = 'USER' AND target_id = p_recipient::text);
  END IF;

  -- Invitation : seul un membre de l'entité y invite.
  IF p_type = 'USER_INVITED_TO_UNIT' THEN
    RETURN public.notification_in_entity(v_rel_type, v_rel, p_sender);
  END IF;

  RETURN
    -- Une entité en commun.
    EXISTS (SELECT 1 FROM guild_members a JOIN guild_members b USING (guild_id) WHERE a.user_id = p_sender AND b.user_id = p_recipient)
    OR EXISTS (SELECT 1 FROM company_members a JOIN company_members b USING (company_id) WHERE a.user_id = p_sender AND b.user_id = p_recipient)
    OR EXISTS (SELECT 1 FROM pod_members a JOIN pod_members b USING (pod_id) WHERE a.user_id = p_sender AND b.user_id = p_recipient)
    OR EXISTS (SELECT 1 FROM quest_participants a JOIN quest_participants b USING (quest_id) WHERE a.user_id = p_sender AND b.user_id = p_recipient)
    OR EXISTS (SELECT 1 FROM quests q WHERE (q.created_by_user_id = p_recipient AND public.notification_in_entity('QUEST', q.id, p_sender))
                                         OR (q.created_by_user_id = p_sender AND public.notification_in_entity('QUEST', q.id, p_recipient)))
    -- Le destinataire suit l'expéditeur, ou une entité dont l'expéditeur est membre.
    OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = p_recipient AND (
         (f.target_type = 'USER' AND f.target_id = p_sender::text)
         OR (upper(f.target_type) IN ('GUILD', 'COMPANY', 'POD', 'QUEST')
             AND public.notification_in_entity(f.target_type, public.notification_uuid(f.target_id), p_sender))))
    -- Le destinataire administre l'entité concernée (candidature, partenariat, proposition…).
    OR public.notification_entity_admin(v_rel_type, v_rel, p_recipient)
    -- Une candidature du destinataire chez une entité que l'expéditeur administre.
    OR EXISTS (SELECT 1 FROM guild_applications a WHERE a.applicant_user_id = p_recipient AND public.notification_entity_admin('GUILD', a.guild_id, p_sender))
    OR EXISTS (SELECT 1 FROM company_applications a WHERE a.applicant_user_id = p_recipient AND public.notification_entity_admin('COMPANY', a.company_id, p_sender))
    OR EXISTS (SELECT 1 FROM pod_applications a WHERE a.applicant_user_id = p_recipient AND public.notification_entity_admin('POD', a.pod_id, p_sender))
    -- Une publication de l'expéditeur sur le mur du destinataire, un vote sur son sondage.
    OR EXISTS (SELECT 1 FROM feed_posts p WHERE p.id = v_rel AND p.author_user_id = p_sender
               AND upper(p.context_type) = 'USER' AND p.context_id = p_recipient)
    OR EXISTS (SELECT 1 FROM decision_poll_votes v JOIN decision_polls d ON d.id = v.poll_id
               WHERE v.user_id = p_sender AND d.created_by = p_recipient)
    -- Une contribution du destinataire à une quête de l'expéditeur.
    OR EXISTS (SELECT 1 FROM contribution_logs l WHERE l.user_id = p_recipient AND l.quest_id IS NOT NULL
               AND public.notification_in_entity('QUEST', l.quest_id, p_sender));
END $$;
