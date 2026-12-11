-- Commentaires : notify_comment ne prévenait plus le propriétaire d'un objet commenté.
--
-- 20270113130000_notify_comments.sql choisit ce propriétaire par un CASE dont une branche lit
-- quest_proposals.proposer_id, qui est en texte (les autres branches rendent un uuid). Postgres refuse
-- alors toute l'expression (« CASE types uuid and text cannot be matched », 42804) dès qu'un
-- commentaire porte sur autre chose qu'une guilde ou une organisation : quêtes, pods, événements,
-- services, formations, publications, profils, nouvelles et propositions de quête. L'écran avale
-- l'erreur : depuis le lot 2, ces commentaires (et les mentions qu'ils contiennent) ne préviennent
-- personne. La branche convertit maintenant l'identifiant (une proposition faite au nom d'une
-- structure n'a pas de personne à prévenir) ; le reste de la fonction est inchangé.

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
      WHEN 'QUEST_PROPOSAL' THEN (SELECT public.notification_uuid(proposer_id) FROM quest_proposals WHERE id = v_tid AND upper(proposer_type) = 'USER')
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
