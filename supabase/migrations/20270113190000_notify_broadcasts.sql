-- Diffusions et publications : preuve exacte, puis fermeture de send_notifications.
--
-- Cinquième et dernier lot thématique après la barrière send_notifications (décision de PA du
-- 2026-12-11). Les dix derniers types que les écrans pouvaient encore écrire passent par des fonctions
-- qui relisent la ligne écrite (publication, nouvelle, quête, proposition, service, message, vote),
-- vérifient l'appelant, choisissent les destinataires dans la base et écrivent le texte :
--   - notify_feed_post(publication) : son auteur, dans les 15 minutes. Mur d'une personne : cette
--     personne. Guilde, organisation, pod ou quête : les membres qui voient le salon (room_allows) ou
--     la quête (quest_access_level), seulement si l'auteur parle pour l'entité (admin, hôte, responsable,
--     comme @membres au lot 2 ; les admins seulement pour une publication réservée aux admins) ; les abonnés de l'entité, en plus, pour une publication publique hors
--     salon. Les abonnés de l'auteur : pour une publication originale, publique et hors salon, dans une
--     guilde ou une organisation (comme avant) ;
--   - notify_quest_update(nouvelle) : son auteur, de l'équipe de la quête (équipe ou responsable au
--     registre, comme l'écran) et autorisé à y écrire ; les participants qui en voient le contenu ;
--   - notify_quest_created(quête) : la personne qui vient de la créer ; les membres de sa guilde et ses
--     abonnés, chacun seulement s'il voit la quête (une quête réservée à l'équipe ne s'annonce pas) ;
--   - notify_quest_proposal(proposition) : son auteur, qui voit la quête et peut y écrire ; la personne
--     qui l'a créée ;
--   - notify_service_created(service) : la personne qui le propose ; ses abonnés ;
--   - notify_pod_message(message) : son auteur, membre du pod ; les autres membres ;
--   - notify_decision_vote(décision) : le vote que l'appelant vient d'enregistrer ; la personne qui a
--     ouvert la décision, une fois par vote.
-- Les diffusions sont écrites en une requête (notification_broadcast) avec les mêmes plafonds que
-- notification_write : 30 par heure et par destinataire, 2 000 par heure et par expéditeur.
-- Ensuite send_notifications n'est plus exécutable par les comptes : aucun écran ne l'appelle plus,
-- et aucune politique ne permet d'écrire dans notifications. Les seules écritures restantes sont les
-- fonctions notify_* (preuve exacte), notify_platform_admins (signalements vers les admins de la
-- plateforme), notify-fan-out et les autres fonctions serveur (clé de service).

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
    ('mentionFollowers', 'Tous les abonné·es ont été mentionné·es', '{{actor}} a mentionné @abonnés : « {{snippet}} »'),
    -- lot 3 : adhésions, rôles, invitations, candidatures
    ('joinRequest', 'Nouvelle demande pour {{entity}}', '{{applicant}} demande à rejoindre {{entity}}'),
    ('applicationApproved', 'Candidature acceptée', 'Votre candidature à {{entity}} est acceptée'),
    ('applicationRefused', 'Candidature non retenue', 'Votre candidature à {{entity}} n''a pas été retenue'),
    ('guildMemberAdded', 'Ajout à une guilde', 'Vous avez été ajouté·e à {{guild}}'),
    ('membershipInvite', 'Devenez adhérent de {{guild}}', 'Votre candidature est acceptée. Vous êtes observateur ; l''adhésion avec cotisation ouvre l''accès complet.'),
    ('invitedTo.quest', 'Invitation à une quête', '{{inviter}} vous invite dans « {{entity}} »'),
    ('invitedTo.guild', 'Invitation à une guilde', '{{inviter}} vous invite dans « {{entity}} »'),
    ('invitedTo.pod', 'Invitation à un pod', '{{inviter}} vous invite dans « {{entity}} »'),
    ('invitedTo.company', 'Invitation à une organisation', '{{inviter}} vous invite dans « {{entity}} »'),
    ('guildRoleChanged', 'Rôle modifié', 'Votre rôle dans {{guild}} est maintenant : {{role}}'),
    ('podHostGranted', 'Vous êtes maintenant hôte du pod', 'Vous êtes désormais hôte de « {{pod}} »'),
    ('podHostRemoved', 'Rôle d''hôte du pod mis à jour', 'Votre rôle d''hôte dans « {{pod}} » a changé'),
    ('roleAssigned', 'Nouveau rôle', 'Vous avez reçu le rôle « {{role}} »'),
    ('partnershipAccepted', 'Partenariat accepté', 'Votre partenariat avec {{partner}} est accepté'),
    ('newFollower', 'Nouvel abonné·e', '{{actor}} vous suit'),
    -- lot 4 : économie et contrats des quêtes
    ('contributionLogged', 'Contribution enregistrée', '{{amount}} {{unit}} pour « {{quest}} » dans {{entity}}'),
    ('questFundedCredits', 'Quête financée !', '{{actor}} a ajouté {{amount}} $CTG à votre quête « {{quest}} »'),
    ('questDistribution', 'Vous avez reçu une distribution', '{{amount}} reçus de la quête « {{quest}} »'),
    ('ocuExitStarted', 'Sortie de la quête « {{quest}} »', 'Une procédure de sortie a été ouverte. Le règlement reste à décider.'),
    ('ocuExitSettled', 'Sortie de la quête « {{quest}} »', 'Votre sortie est enregistrée. Règlement : {{amount}} ({{pct}} % de la valeur).'),
    ('contractSignatureRequest', 'Signature de contrat demandée', 'On vous demande de signer le contrat de « {{quest}} »'),
    ('contractDeclined', 'Signature de contrat refusée', '{{actor}} a refusé de signer le contrat de « {{quest}} »'),
    ('amendmentProposed', 'Avenant n° {{number}} proposé', 'Un nouvel avenant est proposé au contrat de « {{quest}} »'),
    -- lot 5 : diffusions et publications
    ('wallPost', 'Nouvelle publication sur votre mur', '{{actor}} a publié sur votre mur'),
    ('entityPostBy', 'Nouvelle publication dans {{entity}}', '{{actor}} a publié dans {{entity}}'),
    ('entityPostInRoom', 'Nouvelle publication dans {{entity}}', '{{actor}} a publié dans #{{room}} — {{entity}}'),
    ('followedUserPost', 'Nouvelle publication d''une personne suivie', '{{actor}} a publié une nouvelle publication'),
    ('questUpdate', 'Nouvelle actualité de quête', '« {{update}} »'),
    ('guildQuestCreated', 'Nouvelle quête dans votre guilde', 'La quête « {{quest}} » vient d''être créée'),
    ('followedUserQuest', 'Nouvelle quête d''une personne suivie', 'La quête « {{quest}} » vient d''être créée'),
    ('questProposalSubmitted', 'Nouvelle proposition sur votre quête', '{{actor}} a proposé : « {{proposal}} »'),
    ('followedUserService', 'Nouveau service de {{actor}}', '« {{service}} » — réserver une séance'),
    ('podMessage', 'Nouveau message dans un pod', '« {{snippet}} »'),
    ('decisionVote', 'Quelqu''un a répondu à votre décision', 'Un membre a répondu à « {{question}} »')
  ) AS v(k, ti, bo) WHERE v.k = p_key;
  IF title IS NULL THEN RAISE EXCEPTION 'Unknown notification text %', p_key; END IF;
  FOR kv IN SELECT e.key, e.value FROM jsonb_each_text(coalesce(p_params, '{}'::jsonb)) e LOOP
    title := replace(title, '{{' || kv.key || '}}', coalesce(kv.value, ''));
    body := replace(body, '{{' || kv.key || '}}', coalesce(kv.value, ''));
  END LOOP;
END $$;

-- Écrit la même notification à plusieurs personnes en une requête, avec les plafonds de notification_write.
CREATE OR REPLACE FUNCTION public.notification_broadcast(
  p_sender uuid, p_users uuid[], p_type text, p_key text, p_params jsonb,
  p_rel_type text, p_rel_id text, p_link text, p_data jsonb DEFAULT '{}'::jsonb)
RETURNS integer LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_text record;
  v_left int;
  v_n int;
BEGIN
  IF p_sender IS NULL OR p_users IS NULL THEN RETURN 0; END IF;
  SELECT greatest(0, 2000 - count(*))::int INTO v_left FROM notifications
    WHERE sender_user_id = p_sender AND user_id <> p_sender AND created_at > now() - interval '1 hour';
  IF v_left = 0 THEN RETURN 0; END IF;
  SELECT * INTO v_text FROM public.notification_fr_text(p_key, p_params);
  INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id, deep_link_url, data, sender_user_id)
  SELECT c.u, p_type, v_text.title, nullif(v_text.body, ''), p_rel_type, p_rel_id, p_link,
         coalesce(p_data, '{}'::jsonb) || jsonb_build_object('i18n', jsonb_build_object('key', p_key, 'params', p_params)),
         p_sender
  FROM (SELECT DISTINCT u FROM unnest(p_users) AS u) c
  WHERE c.u IS NOT NULL AND c.u <> p_sender
    AND EXISTS (SELECT 1 FROM profiles WHERE user_id = c.u)
    AND NOT (p_data ? 'sourceId' AND EXISTS (SELECT 1 FROM notifications n WHERE n.user_id = c.u AND n.type = p_type
             AND n.sender_user_id = p_sender AND n.data->>'sourceId' = p_data->>'sourceId'))
    AND (SELECT count(*) FROM notifications n WHERE n.user_id = c.u AND n.sender_user_id = p_sender
         AND n.created_at > now() - interval '1 hour') < 30
  LIMIT v_left;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END $$;

-- Abonnés d'une personne ou d'une entité.
CREATE OR REPLACE FUNCTION public.notification_followers(p_type text, p_id uuid)
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT DISTINCT follower_id FROM follows WHERE target_type = upper(p_type) AND target_id = p_id::text
$$;

-- Membres d'une guilde, organisation, pod ou quête.
CREATE OR REPLACE FUNCTION public.notification_members(p_type text, p_id uuid)
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT user_id FROM guild_members WHERE upper(p_type) = 'GUILD' AND guild_id = p_id
  UNION SELECT user_id FROM company_members WHERE upper(p_type) = 'COMPANY' AND company_id = p_id
  UNION SELECT user_id FROM pod_members WHERE upper(p_type) = 'POD' AND pod_id = p_id
  UNION SELECT user_id FROM quest_participants WHERE upper(p_type) = 'QUEST' AND quest_id = p_id
$$;

-- Une publication que l'appelant vient d'écrire.
CREATE OR REPLACE FUNCTION public.notify_feed_post(p_post_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  p record;
  v_ctx text;
  v_entity uuid;
  v_actor text;
  v_label text;
  v_link text;
  v_room text;
  v_public boolean;
  v_members uuid[] := '{}';
  v_n int := 0;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Sign in to send notifications' USING ERRCODE = '42501'; END IF;
  SELECT * INTO p FROM feed_posts WHERE id = p_post_id AND author_user_id = v_caller
    AND NOT coalesce(is_deleted, false) AND created_at > now() - interval '15 minutes';
  IF NOT FOUND THEN RAISE EXCEPTION 'No recent post to announce' USING ERRCODE = '42501'; END IF;
  v_ctx := replace(upper(coalesce(p.context_type, '')), '_DISCUSSION', '');
  v_entity := public.notification_uuid(p.context_id::text);
  v_actor := public.notification_actor_name(v_caller);
  v_public := lower(coalesce(p.visibility, 'public')) = 'public' AND p.room_id IS NULL;

  -- Sur le mur d'une autre personne : cette personne.
  IF v_ctx = 'USER' AND v_entity IS NOT NULL AND v_entity <> v_caller THEN
    IF public.notification_write(v_caller, v_entity, 'FOLLOWED_USER_NEW_POST', 'wallPost', jsonb_build_object('actor', v_actor),
         'FEED_POST', p.id::text, '/users/' || v_entity, jsonb_build_object('sourceId', p.id)) THEN
      v_n := v_n + 1;
    END IF;
  END IF;

  -- Dans une guilde, une organisation, un pod ou une quête : seulement si l'auteur parle pour l'entité.
  IF v_ctx IN ('GUILD', 'COMPANY', 'POD', 'QUEST') AND v_entity IS NOT NULL
     AND coalesce(public.notification_entity_admin(v_ctx, v_entity, v_caller), false) THEN
    v_label := public.notification_entity_label(v_ctx, v_entity);
    v_link := public.notification_entity_route(v_ctx, v_entity);
    IF p.room_id IS NOT NULL THEN
      SELECT name INTO v_room FROM discussion_rooms WHERE id = p.room_id;
      v_link := v_link || '?tab=discussion&room=' || p.room_id;
    END IF;
    SELECT coalesce(array_agg(m), '{}') INTO v_members FROM public.notification_members(v_ctx, v_entity) m
      WHERE (p.room_id IS NULL OR public.room_allows(p.room_id, m, 'view'))
        AND (lower(coalesce(p.visibility, 'public')) <> 'admins' OR coalesce(public.notification_entity_admin(v_ctx, v_entity, m), false))
        AND (v_ctx <> 'QUEST' OR public.quest_access_level(v_entity, m) = 'full');
    v_n := v_n + public.notification_broadcast(v_caller, v_members, 'FOLLOWED_ENTITY_NEW_POST',
      CASE WHEN p.room_id IS NULL THEN 'entityPostBy' ELSE 'entityPostInRoom' END,
      jsonb_build_object('entity', v_label, 'actor', v_actor, 'room', coalesce(v_room, '')),
      v_ctx, v_entity::text, v_link, jsonb_build_object('sourceId', p.id));
    -- Les abonnés de la guilde ou de l'organisation : une publication publique hors salon.
    IF v_public AND v_ctx IN ('GUILD', 'COMPANY') THEN
      v_n := v_n + public.notification_broadcast(v_caller,
        ARRAY(SELECT f FROM public.notification_followers(v_ctx, v_entity) f WHERE f <> ALL (v_members)),
        'FOLLOWED_ENTITY_NEW_POST', 'entityPostBy', jsonb_build_object('entity', v_label, 'actor', v_actor),
        v_ctx, v_entity::text, v_link, jsonb_build_object('sourceId', p.id));
    END IF;
  END IF;

  -- Les abonnés de l'auteur, comme avant : une publication originale, publique et hors salon, dans une
  -- guilde ou une organisation (ni publication personnelle ni partage, qui ne les prévenaient pas).
  IF v_public AND v_ctx IN ('GUILD', 'COMPANY') AND p.reshared_post_id IS NULL THEN
    v_n := v_n + public.notification_broadcast(v_caller,
      ARRAY(SELECT f FROM public.notification_followers('USER', v_caller) f WHERE f <> ALL (v_members)),
      'FOLLOWED_USER_NEW_POST', 'followedUserPost', jsonb_build_object('actor', v_actor),
      'FEED_POST', p.id::text, '/users/' || v_caller, jsonb_build_object('sourceId', p.id));
  END IF;
  RETURN jsonb_build_object('inserted', v_n);
END $$;

-- Une nouvelle de quête que l'appelant, de l'équipe de la quête, vient de publier (comme l'écran : la personne
-- qui l'a créée, ses responsables et son équipe).
CREATE OR REPLACE FUNCTION public.notify_quest_update(p_update_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  u record;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Sign in to send notifications' USING ERRCODE = '42501'; END IF;
  SELECT * INTO u FROM quest_updates WHERE id = p_update_id AND author_id = v_caller
    AND NOT coalesce(is_deleted, false) AND NOT coalesce(is_draft, false) AND created_at > now() - interval '15 minutes';
  IF NOT FOUND OR NOT (coalesce(public.notification_entity_admin('QUEST', u.quest_id, v_caller), false)
                       OR public.quest_register_level(u.quest_id, v_caller) >= 4)
     OR NOT public.quest_accepts_writes(u.quest_id, v_caller) THEN
    RAISE EXCEPTION 'Not allowed to announce this update' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object('inserted', public.notification_broadcast(v_caller,
    ARRAY(SELECT m FROM public.notification_members('QUEST', u.quest_id) m WHERE public.quest_access_level(u.quest_id, m) = 'full'),
    'QUEST_UPDATE', 'questUpdate', jsonb_build_object('update', left(coalesce(u.title, ''), 120)),
    'QUEST', u.quest_id::text, '/quests/' || u.quest_id || '#updates', jsonb_build_object('sourceId', u.id)));
END $$;

-- Une quête que l'appelant vient de créer : sa guilde et ses abonnés, chacun seulement s'il la voit.
CREATE OR REPLACE FUNCTION public.notify_quest_created(p_quest_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  q record;
  v_members uuid[] := '{}';
  v_n int := 0;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Sign in to send notifications' USING ERRCODE = '42501'; END IF;
  SELECT * INTO q FROM quests WHERE id = p_quest_id AND created_by_user_id = v_caller
    AND NOT coalesce(is_deleted, false) AND NOT coalesce(is_draft, false) AND created_at > now() - interval '15 minutes';
  IF NOT FOUND THEN RAISE EXCEPTION 'No recent quest to announce' USING ERRCODE = '42501'; END IF;
  IF q.guild_id IS NOT NULL THEN
    SELECT coalesce(array_agg(m), '{}') INTO v_members FROM public.notification_members('GUILD', q.guild_id) m
      WHERE public.quest_access_level(q.id, m) <> 'none';
    v_n := public.notification_broadcast(v_caller, v_members, 'GUILD_QUEST_CREATED', 'guildQuestCreated',
      jsonb_build_object('quest', q.title), 'QUEST', q.id::text, '/quests/' || q.id, jsonb_build_object('sourceId', q.id));
  END IF;
  v_n := v_n + public.notification_broadcast(v_caller,
    ARRAY(SELECT f FROM public.notification_followers('USER', v_caller) f
          WHERE f <> ALL (v_members) AND public.quest_access_level(q.id, f) <> 'none'),
    'QUEST_CREATED', 'followedUserQuest', jsonb_build_object('quest', q.title), 'QUEST', q.id::text, '/quests/' || q.id,
    jsonb_build_object('sourceId', q.id));
  RETURN jsonb_build_object('inserted', v_n);
END $$;

-- Une proposition que l'appelant vient de faire sur une quête qu'il voit.
CREATE OR REPLACE FUNCTION public.notify_quest_proposal(p_proposal_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  pr record;
  v_owner uuid;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Sign in to send notifications' USING ERRCODE = '42501'; END IF;
  SELECT * INTO pr FROM quest_proposals WHERE id = p_proposal_id AND upper(proposer_type) = 'USER'
    AND proposer_id::text = v_caller::text AND created_at > now() - interval '15 minutes';
  IF NOT FOUND OR public.quest_access_level(pr.quest_id, v_caller) = 'none'
     OR NOT public.quest_accepts_writes(pr.quest_id, v_caller) THEN
    RAISE EXCEPTION 'No recent proposal to announce' USING ERRCODE = '42501';
  END IF;
  SELECT created_by_user_id INTO v_owner FROM quests WHERE id = pr.quest_id;
  RETURN jsonb_build_object('inserted', CASE WHEN public.notification_write(v_caller, v_owner, 'QUEST_PROPOSAL_SUBMITTED', 'questProposalSubmitted',
    jsonb_build_object('actor', public.notification_actor_name(v_caller), 'proposal', left(coalesce(pr.title, ''), 120)),
    'QUEST', pr.quest_id::text, '/quests/' || pr.quest_id, jsonb_build_object('sourceId', pr.id)) THEN 1 ELSE 0 END);
END $$;

-- Un service que l'appelant vient de proposer : ses abonnés.
CREATE OR REPLACE FUNCTION public.notify_service_created(p_service_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  s record;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Sign in to send notifications' USING ERRCODE = '42501'; END IF;
  SELECT * INTO s FROM services WHERE id = p_service_id
    AND (provider_user_id = v_caller OR (upper(coalesce(owner_type, '')) = 'USER' AND owner_id::text = v_caller::text))
    AND NOT coalesce(is_deleted, false) AND NOT coalesce(is_draft, false) AND created_at > now() - interval '15 minutes';
  IF NOT FOUND THEN RAISE EXCEPTION 'No recent service to announce' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object('inserted', public.notification_broadcast(v_caller,
    ARRAY(SELECT public.notification_followers('USER', v_caller)),
    'FOLLOWED_USER_NEW_SERVICE', 'followedUserService',
    jsonb_build_object('actor', public.notification_actor_name(v_caller), 'service', left(coalesce(s.title, ''), 120)),
    'SERVICE', s.id::text, '/services/' || s.id, jsonb_build_object('sourceId', s.id)));
END $$;

-- Un message que l'appelant, membre du pod, vient d'écrire dans sa discussion.
CREATE OR REPLACE FUNCTION public.notify_pod_message(p_message_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  m record;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Sign in to send notifications' USING ERRCODE = '42501'; END IF;
  SELECT msg.id, msg.message_text, t.entity_id INTO m
    FROM unit_chat_messages msg JOIN unit_chat_threads t ON t.id = msg.thread_id
    WHERE msg.id = p_message_id AND msg.sender_user_id = v_caller AND upper(t.entity_type::text) = 'POD'
      AND msg.created_at > now() - interval '15 minutes';
  IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM pod_members WHERE pod_id::text = m.entity_id::text AND user_id = v_caller) THEN
    RAISE EXCEPTION 'No recent pod message to announce' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object('inserted', public.notification_broadcast(v_caller,
    ARRAY(SELECT public.notification_members('POD', m.entity_id::uuid)),
    'POD_MESSAGE', 'podMessage', jsonb_build_object('snippet', left(coalesce(m.message_text, ''), 60)),
    'POD', m.entity_id::text, '/pods/' || m.entity_id || '#chat', jsonb_build_object('sourceId', m.id)));
END $$;

-- Un vote que l'appelant vient d'enregistrer : la personne qui a ouvert la décision.
CREATE OR REPLACE FUNCTION public.notify_decision_vote(p_poll_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_vote uuid;
  d record;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Sign in to send notifications' USING ERRCODE = '42501'; END IF;
  SELECT id INTO v_vote FROM decision_poll_votes WHERE poll_id = p_poll_id AND user_id = v_caller
    AND created_at > now() - interval '15 minutes' ORDER BY created_at DESC LIMIT 1;
  IF v_vote IS NULL THEN RAISE EXCEPTION 'No recent vote to announce' USING ERRCODE = '42501'; END IF;
  SELECT * INTO d FROM decision_polls WHERE id = p_poll_id;
  RETURN jsonb_build_object('inserted', CASE WHEN public.notification_write(v_caller, d.created_by, 'ENTITY_NEW_DECISION', 'decisionVote',
    jsonb_build_object('question', left(coalesce(d.question, ''), 60)), upper(d.entity_type), d.entity_id::text,
    public.notification_entity_route(d.entity_type, public.notification_uuid(d.entity_id::text)) || '?tab=decisions&decision=' || d.id,
    jsonb_build_object('sourceId', v_vote)) THEN 1 ELSE 0 END);
END $$;

REVOKE ALL ON FUNCTION public.notification_broadcast(uuid, uuid[], text, text, jsonb, text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notification_followers(text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notification_members(text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_feed_post(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.notify_quest_update(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.notify_quest_created(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.notify_quest_proposal(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.notify_service_created(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.notify_pod_message(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.notify_decision_vote(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notify_feed_post(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.notify_quest_update(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.notify_quest_created(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.notify_quest_proposal(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.notify_service_created(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.notify_pod_message(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.notify_decision_vote(uuid) TO authenticated;

-- Fermeture de la barrière générique : plus aucun type ne passe par send_notifications, et les comptes
-- ne peuvent plus l'appeler. La fonction reste (retour en arrière simple) mais n'est plus exécutable.
CREATE OR REPLACE FUNCTION public.notification_client_types()
RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
  SELECT ARRAY[]::text[]
$$;
REVOKE ALL ON FUNCTION public.send_notifications(jsonb) FROM PUBLIC, anon, authenticated;
