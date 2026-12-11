-- Migrations à appliquer en une fois (2026-12-11).
-- Ordre : correctif commentaires (#156), lot 5 des notifications (#158), puis les 7 migrations du tri.
-- Tout est rejouable sans risque : fonctions en CREATE OR REPLACE, triggers, politiques et contraintes supprimés avant d'être recréés.
-- Le tout passe dans une seule transaction : si une partie échoue, rien n'est appliqué.
-- Ensuite : republier (front + fonction opportunity-engine).


-- ============================================================
-- correctif-commentaires-1.sql
-- ============================================================

-- 1/3 · Correctif commentaires : migration 20270113180000_notify_comment_proposer.sql (branche securite/notify-comment-proposer).
-- À coller tel quel. Ne change qu'une fonction (notify_comment) ; rien d'autre n'est touché.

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


-- ============================================================
-- lot5-1-migration.sql
-- ============================================================

-- Lot 5 · migration 20270113190000_notify_broadcasts.sql (branche securite/notifications-lot5).
-- À coller APRÈS correctif-commentaires-1.sql. Elle ferme send_notifications : publier le site
-- (écrans de la branche lot 5) juste après, sinon les anciens écrans n'envoient plus ces notifications.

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


-- ============================================================
-- 1-20270113200000_journeys_profile_initiative.sql
-- ============================================================

-- 1/7 · migration 20270113200000_journeys_profile_initiative (fusionnée dans main le 11/12).

-- « Mes parcours » : deux parcours de plus (décisions de PA du 11/12, parcours « Faire connaître mon initiative »).
-- « profile » : prénom et nom, photo, LinkedIn, territoire, centres d'intérêt, pour un compte de moins de 90 jours,
-- puisque le compte s'ouvre maintenant sans rien demander. « initiative » : présentation, image, membres ou équipe,
-- premier besoin, pour la guilde, la quête hors guilde ou l'organisation créée depuis moins de 90 jours.
-- Mêmes règles que le reste : SECURITY INVOKER, étapes calculées d'après l'état réel, parcours fini non renvoyé.
-- Annulation : supabase/rollbacks/20270113200000_journeys_profile_initiative.sql (version du 10/01).

CREATE OR REPLACE FUNCTION public.my_journeys()
RETURNS TABLE (journey text, context_type text, context_id uuid, context_name text, ref_id uuid, ref_name text,
  steps jsonb, started_at timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH me AS (SELECT auth.uid() AS uid),
  filled AS NOT MATERIALIZED (
    -- Une fiche « complète » a un logo et une présentation (jamais de texte de remplissage, cf. AGENTS.md).
    SELECT 'GUILD'::text AS t, g.id, g.name, coalesce(g.logo_url, '') <> '' AND coalesce(btrim(g.description), '') <> '' AS ok
    FROM guilds g WHERE NOT coalesce(g.is_deleted, false)
    UNION ALL
    SELECT 'COMPANY', c.id, c.name, coalesce(c.logo_url, '') <> '' AND coalesce(btrim(c.description), '') <> ''
    FROM companies c WHERE NOT coalesce(c.is_deleted, false)
  ),
  all_journeys AS (
    -- 1. Adhérent·e d'une guilde (adhésion depuis son site ou /rejoindre).
    SELECT 'member'::text AS journey, 'GUILD'::text AS ctype, p.guild_id AS cid, g.name AS cname,
      NULL::uuid AS ref_id, NULL::text AS ref_name, min(p.created_at) AS started,
      jsonb_build_array(
        jsonb_build_object('key', 'paid', 'done', true),
        jsonb_build_object('key', 'introduce', 'done', EXISTS (SELECT 1 FROM feed_posts f
          WHERE f.context_type = 'GUILD' AND f.context_id = p.guild_id AND f.author_user_id = me.uid AND NOT coalesce(f.is_deleted, false))),
        jsonb_build_object('key', 'follow_quest', 'done', EXISTS (SELECT 1 FROM quest_participants qp JOIN quests q ON q.id = qp.quest_id
          WHERE qp.user_id = me.uid AND q.guild_id = p.guild_id))
      ) AS steps
    FROM user_guild_plans p JOIN guilds g ON g.id = p.guild_id, me
    WHERE p.user_id = me.uid AND p.status = 'active' AND NOT coalesce(g.is_deleted, false)
    GROUP BY p.guild_id, g.name, me.uid

    -- 2. Sièges d'une structure : seulement pour qui les gère (manages_seat), jamais pour un simple admin de la guilde.
    UNION ALL
    SELECT 'seats', coalesce(s.payer_entity_type, 'PROFILE'), s.payer_entity_id, e.name, s.guild_id, g.name, min(s.created_at),
      jsonb_build_array(
        jsonb_build_object('key', 'paid', 'done', true),
        jsonb_build_object('key', 'assign', 'done', NOT bool_or(s.redeemed_by_user_id IS NULL)),
        jsonb_build_object('key', 'confirm', 'done', NOT EXISTS (SELECT 1 FROM guild_affiliations f
          WHERE f.guild_id = s.guild_id AND f.entity_type = s.payer_entity_type AND f.entity_id = s.payer_entity_id AND f.status = 'pending'))
      ) || CASE WHEN s.payer_entity_id IS NULL THEN '[]'::jsonb
        ELSE jsonb_build_array(jsonb_build_object('key', 'entity_profile', 'done', coalesce(bool_and(e.ok), false))) END
    FROM guild_membership_codes s
    JOIN guilds g ON g.id = s.guild_id
    LEFT JOIN filled e ON e.t = s.payer_entity_type AND e.id = s.payer_entity_id
    WHERE s.revoked_at IS NULL AND (s.valid_until IS NULL OR s.valid_until > now())
      AND public.manages_seat(s.guild_id, s.payer_user_id, s.payer_entity_type, s.payer_entity_id)
    GROUP BY s.guild_id, g.name, s.payer_entity_type, s.payer_entity_id, e.name

    -- 3. Revendication d'une fiche importée (la dernière demande non refusée par guilde).
    UNION ALL
    SELECT 'claim', 'GUILD', r.guild_id, e.name, NULL, NULL, r.created_at,
      jsonb_build_array(
        jsonb_build_object('key', 'requested', 'done', true),
        jsonb_build_object('key', 'accepted', 'done', r.status = 'accepted'),
        jsonb_build_object('key', 'profile', 'done', e.ok),
        jsonb_build_object('key', 'first_quest', 'done', EXISTS (SELECT 1 FROM quests q
          WHERE q.guild_id = r.guild_id AND NOT coalesce(q.is_deleted, false) AND NOT coalesce(q.is_draft, false)))
      )
    FROM (SELECT DISTINCT ON (c.guild_id) c.* FROM guild_claim_requests c, me
          WHERE c.user_id = me.uid AND c.status IN ('pending', 'accepted') ORDER BY c.guild_id, c.created_at DESC) r
    JOIN filled e ON e.t = 'GUILD' AND e.id = r.guild_id

    -- 4. Réseau intégré par son assistant : dossier déposé…
    UNION ALL
    SELECT 'network', 'DRAFT', NULL, d.payload #>> '{organisation,nom}', d.id, NULL, d.created_at,
      jsonb_build_array(
        jsonb_build_object('key', 'deposited', 'done', true),
        jsonb_build_object('key', 'validated', 'done', false),
        jsonb_build_object('key', 'profile', 'done', false),
        jsonb_build_object('key', 'first_needs', 'done', false))
    FROM integration_drafts d, me
    WHERE d.user_id = me.uid AND d.expires_at > now()

    -- … puis validé : la guilde existe, il reste à la compléter.
    UNION ALL
    SELECT 'network', 'GUILD', r.guild_id, e.name, NULL, NULL, r.validated_at,
      jsonb_build_array(
        jsonb_build_object('key', 'deposited', 'done', true),
        jsonb_build_object('key', 'validated', 'done', true),
        jsonb_build_object('key', 'profile', 'done', e.ok),
        jsonb_build_object('key', 'first_needs', 'done', EXISTS (SELECT 1 FROM quest_needs n JOIN quests q ON q.id = n.quest_id
          WHERE q.guild_id = r.guild_id AND n.status = 'OPEN')))
    FROM integration_records r JOIN filled e ON e.t = 'GUILD' AND e.id = r.guild_id, me
    WHERE r.validated_by = me.uid

    -- 5. Quête dont on est responsable et qui a un cadre (activée depuis le site d'une guilde ou publiée ici).
    UNION ALL
    SELECT 'quest', 'QUEST', q.id, q.title, NULL, NULL, min(c.published_at),
      jsonb_build_array(
        jsonb_build_object('key', 'cadre', 'done', true),
        jsonb_build_object('key', 'team', 'done', (SELECT count(*) FROM quest_participants qp WHERE qp.quest_id = q.id) > 1),
        jsonb_build_object('key', 'needs_reviewed', 'done', NOT EXISTS (SELECT 1 FROM need_suggestions s
          WHERE s.quest_id = q.id AND s.kind = 'implied' AND s.status = 'suggested')),
        jsonb_build_object('key', 'needs', 'done', EXISTS (SELECT 1 FROM quest_needs n WHERE n.quest_id = q.id AND n.status = 'OPEN')))
    FROM quests q JOIN quest_cadres c ON c.quest_id = q.id, me
    WHERE q.closed_at IS NULL AND NOT coalesce(q.is_deleted, false) AND public.is_quest_admin(q.id, me.uid)
    GROUP BY q.id, q.title

    -- 6. Compétences → services réservables.
    UNION ALL
    SELECT 'skills', 'PROFILE', me.uid, NULL, NULL, NULL, min(k.created_at),
      jsonb_build_array(
        jsonb_build_object('key', 'confirm', 'done', bool_or(k.status = 'confirmed')),
        jsonb_build_object('key', 'service', 'done', EXISTS (SELECT 1 FROM services v
          WHERE v.provider_user_id = me.uid AND coalesce(v.is_active, true) AND NOT coalesce(v.is_deleted, false))),
        jsonb_build_object('key', 'availability', 'done', EXISTS (SELECT 1 FROM availability_rules a
          WHERE a.provider_user_id = me.uid AND coalesce(a.is_active, true))),
        jsonb_build_object('key', 'first_booking', 'done', EXISTS (SELECT 1 FROM bookings b
          WHERE b.provider_user_id = me.uid AND b.status IN ('ACCEPTED', 'CONFIRMED', 'COMPLETED'))))
    FROM capabilities k, me
    WHERE k.owner_type = 'profile' AND k.owner_id = me.uid AND k.category IN ('SKILLS', 'MENTORSHIP') AND k.status <> 'dismissed'
    GROUP BY me.uid

    -- 7. Votre profil, pour un compte de moins de 90 jours (décision de PA du 11/12 : le compte s'ouvre sans rien
    -- demander, le prénom et le nom viennent juste après, le reste ici, à son rythme).
    UNION ALL
    SELECT 'profile', 'PROFILE', me.uid, NULL, NULL, NULL, p.created_at,
      jsonb_build_array(
        jsonb_build_object('key', 'name', 'done', coalesce(btrim(p.name), '') <> ''),
        jsonb_build_object('key', 'photo', 'done', coalesce(p.avatar_url, '') <> ''),
        jsonb_build_object('key', 'linkedin', 'done', coalesce(p.linkedin_url, '') <> ''),
        jsonb_build_object('key', 'territory', 'done', EXISTS (SELECT 1 FROM user_territories ut WHERE ut.user_id = me.uid)),
        jsonb_build_object('key', 'interests', 'done', EXISTS (SELECT 1 FROM user_topics tp WHERE tp.user_id = me.uid)))
    FROM profiles p, me
    WHERE p.user_id = me.uid AND p.created_at > now() - interval '90 days'

    -- 8. Votre initiative, créée depuis moins de 90 jours (« Faire connaître mon initiative », ou à la main) :
    -- guilde ou lieu qu'on a créé (hors fiches importées et réseaux intégrés, qui ont leur parcours)…
    UNION ALL
    SELECT 'initiative', 'GUILD', g.id, g.name, NULL, NULL, g.created_at,
      jsonb_build_array(
        jsonb_build_object('key', 'presentation', 'done', coalesce(btrim(g.description), '') <> ''),
        jsonb_build_object('key', 'picture', 'done', coalesce(g.logo_url, '') <> ''),
        jsonb_build_object('key', 'members', 'done', (SELECT count(*) FROM guild_members m WHERE m.guild_id = g.id) > 1),
        jsonb_build_object('key', 'first_need', 'done', EXISTS (SELECT 1 FROM quest_needs n JOIN quests q ON q.id = n.quest_id
          WHERE q.guild_id = g.id AND n.status = 'OPEN')))
    FROM guilds g, me
    WHERE g.created_by_user_id = me.uid AND NOT coalesce(g.is_deleted, false) AND g.auto_created_by_agent_id IS NULL
      AND g.created_at > now() - interval '90 days'
      AND NOT EXISTS (SELECT 1 FROM integration_records r WHERE r.guild_id = g.id)

    -- … quête hors guilde qu'on a lancée (une quête à cadre a déjà le parcours « quest »)…
    UNION ALL
    SELECT 'initiative', 'QUEST', q.id, q.title, NULL, NULL, q.created_at,
      jsonb_build_array(
        jsonb_build_object('key', 'presentation', 'done', coalesce(btrim(q.description), '') <> ''),
        jsonb_build_object('key', 'picture', 'done', coalesce(q.cover_image_url, '') <> ''),
        jsonb_build_object('key', 'first_need', 'done', EXISTS (SELECT 1 FROM quest_needs n WHERE n.quest_id = q.id AND n.status = 'OPEN')),
        jsonb_build_object('key', 'team', 'done', (SELECT count(*) FROM quest_participants qp WHERE qp.quest_id = q.id) > 1))
    FROM quests q, me
    WHERE q.created_by_user_id = me.uid AND q.guild_id IS NULL AND q.closed_at IS NULL AND NOT coalesce(q.is_deleted, false)
      AND q.created_at > now() - interval '90 days'
      AND NOT EXISTS (SELECT 1 FROM quest_cadres c WHERE c.quest_id = q.id)

    -- … ou organisation dont on est le contact.
    UNION ALL
    SELECT 'initiative', 'COMPANY', c.id, c.name, NULL, NULL, c.created_at,
      jsonb_build_array(
        jsonb_build_object('key', 'presentation', 'done', coalesce(btrim(c.description), '') <> ''),
        jsonb_build_object('key', 'picture', 'done', coalesce(c.logo_url, '') <> ''))
    FROM companies c, me
    WHERE c.contact_user_id = me.uid AND NOT coalesce(c.is_deleted, false) AND c.created_at > now() - interval '90 days'
  )
  SELECT j.journey, j.ctype, j.cid, j.cname, j.ref_id, j.ref_name, j.steps, j.started
  FROM all_journeys j
  WHERE (SELECT uid FROM me) IS NOT NULL
    AND EXISTS (SELECT 1 FROM jsonb_array_elements(j.steps) e WHERE NOT (e ->> 'done')::boolean)
$$;

REVOKE ALL ON FUNCTION public.my_journeys() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_journeys() TO authenticated;


-- ============================================================
-- 2-20270114090000_bookings_party_guard.sql
-- ============================================================

-- 2/7 · migration 20270114090000_bookings_party_guard (fusionnée dans main le 11/12).

-- Réservations : ce que le navigateur peut écrire.
-- Les politiques « Provider can update booking status » et « Requester can update booking »
-- (20260211144828) voulaient figer le paiement, le montant, les identifiants Stripe, le service et les
-- parties, mais comparaient chaque colonne à elle-même (payment_status IS NOT DISTINCT FROM payment_status) :
-- elles ne protégeaient rien. Un demandeur pouvait confirmer sa propre réservation ou la marquer payée, et
-- la création (« Users can create bookings ») acceptait n'importe quel statut de paiement.
--
-- Ces deux déclencheurs ne s'appliquent qu'aux écritures d'une personne connectée (auth.uid() renseigné) qui
-- n'est pas administratrice de la plateforme ; Stripe (stripe-webhook, booking-checkout) écrit avec la clé de
-- service et n'est pas concerné.
-- - Création : montant et devise viennent du service ; un service payant part « en attente de paiement »,
--   jamais confirmé ni payé ; un service sur demande (mission, événement) part en attente ; aucun identifiant
--   Stripe.
-- - Modification : paiement, montant, devise, identifiants Stripe, service et parties ne changent plus. Le
--   demandeur peut annuler et écrire ses notes ; seul le prestataire accepte, refuse ou confirme.

CREATE OR REPLACE FUNCTION public.bookings_insert_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  uid uuid := auth.uid();
  s public.services%ROWTYPE;
BEGIN
  IF uid IS NULL OR public.has_role(uid, 'admin') THEN RETURN NEW; END IF;
  SELECT * INTO s FROM public.services WHERE id = NEW.service_id;
  IF NOT FOUND OR s.is_deleted THEN
    RAISE EXCEPTION 'Service introuvable.' USING ERRCODE = 'P0001';
  END IF;
  NEW.amount := coalesce(s.price_amount, 0);
  NEW.currency := s.price_currency;
  NEW.stripe_checkout_session_id := NULL;
  NEW.stripe_payment_intent_id := NULL;
  IF coalesce(s.price_amount, 0) > 0 THEN
    NEW.payment_status := 'PENDING';
    IF upper(coalesce(NEW.status, '')) NOT IN ('PENDING', 'REQUESTED', 'PENDING_PAYMENT') THEN NEW.status := 'PENDING'; END IF;
  ELSE
    NEW.payment_status := 'NOT_REQUIRED';
  END IF;
  IF s.service_type IN ('service_mission', 'event_attendance')
     AND upper(coalesce(NEW.status, '')) NOT IN ('PENDING', 'REQUESTED', 'PENDING_PAYMENT') THEN
    NEW.status := 'PENDING';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_bookings_insert_guard ON public.bookings;
CREATE TRIGGER trg_bookings_insert_guard
  BEFORE INSERT ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.bookings_insert_guard();

CREATE OR REPLACE FUNCTION public.bookings_update_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid();
BEGIN
  IF uid IS NULL OR public.has_role(uid, 'admin') THEN RETURN NEW; END IF;
  IF NEW.payment_status IS DISTINCT FROM OLD.payment_status
     OR NEW.amount IS DISTINCT FROM OLD.amount
     OR NEW.currency IS DISTINCT FROM OLD.currency
     OR NEW.stripe_checkout_session_id IS DISTINCT FROM OLD.stripe_checkout_session_id
     OR NEW.stripe_payment_intent_id IS DISTINCT FROM OLD.stripe_payment_intent_id
     OR NEW.service_id IS DISTINCT FROM OLD.service_id
     OR NEW.requester_id IS DISTINCT FROM OLD.requester_id
     OR NEW.provider_user_id IS DISTINCT FROM OLD.provider_user_id
     OR NEW.provider_guild_id IS DISTINCT FROM OLD.provider_guild_id
     OR NEW.company_id IS DISTINCT FROM OLD.company_id THEN
    RAISE EXCEPTION 'Le paiement, le service et les parties d''une réservation ne se modifient pas ici.' USING ERRCODE = '42501';
  END IF;
  IF uid = OLD.requester_id AND uid IS DISTINCT FROM OLD.provider_user_id THEN
    IF NEW.status IS DISTINCT FROM OLD.status AND upper(coalesce(NEW.status, '')) <> 'CANCELLED' THEN
      RAISE EXCEPTION 'Seul le prestataire accepte ou confirme une réservation ; vous pouvez l''annuler.' USING ERRCODE = '42501';
    END IF;
    IF NEW.start_date_time IS DISTINCT FROM OLD.start_date_time
       OR NEW.end_date_time IS DISTINCT FROM OLD.end_date_time
       OR NEW.call_url IS DISTINCT FROM OLD.call_url THEN
      RAISE EXCEPTION 'Seul le prestataire modifie la date ou le lien de la séance.' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_bookings_update_guard ON public.bookings;
CREATE TRIGGER trg_bookings_update_guard
  BEFORE UPDATE ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.bookings_update_guard();


-- ============================================================
-- 3-20270114100000_skill_services.sql
-- ============================================================

-- 3/7 · migration 20270114100000_skill_services (fusionnée dans main le 11/12).

-- Compétences → services (décisions de PA du 2026-12-11).
-- Une compétence qu'une personne a confirmée (catégorie SKILLS ou MENTORSHIP) devient automatiquement un service
-- gratuit et réservable : son titre est la compétence, sa description celle de la compétence (vide si elle n'en a
-- pas, jamais de texte de remplissage). Les compétences seulement devinées par le moteur ne deviennent jamais un
-- service : on ne publie pas au nom de quelqu'un ce qu'il n'a pas choisi.
--
-- - Le service garde sa compétence d'origine (services.source_capability_id) et la compétence garde le lien du
--   service dans ses preuves, pour que les opportunités proposent « Réserver ».
-- - Retirer la compétence (« Pas moi », « Retirer », suppression) met le service en pause (is_active = false) ;
--   la reconfirmer le réactive.
-- - Supprimer le service est définitif : il n'est jamais recréé pour cette compétence.
-- - Chaque demande sur un tel service attend que la personne l'accepte ou la refuse (statut PENDING imposé ici,
--   quel que soit ce que le navigateur envoie) ; tant que la personne n'a pas réglé ses disponibilités, le
--   demandeur propose librement une date.
-- - Les compétences déjà confirmées reçoivent leur service une fois, à l'application de cette migration, sauf
--   celles qui s'appuient déjà sur un service publié.

ALTER TABLE public.services
  ADD COLUMN IF NOT EXISTS source_capability_id uuid REFERENCES public.capabilities(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS services_source_capability_uniq
  ON public.services (source_capability_id) WHERE source_capability_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.ensure_capability_service(_capability_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  c public.capabilities%ROWTYPE;
  s_id uuid;
  s_deleted boolean;
  url text;
BEGIN
  SELECT * INTO c FROM public.capabilities WHERE id = _capability_id;
  IF NOT FOUND THEN RETURN NULL; END IF;

  SELECT id, is_deleted INTO s_id, s_deleted FROM public.services WHERE source_capability_id = c.id;

  IF c.status <> 'confirmed' OR c.owner_type <> 'profile' OR c.category NOT IN ('SKILLS', 'MENTORSHIP') THEN
    -- Compétence retirée, plus confirmée ou passée dans une autre catégorie : le service se met en pause.
    UPDATE public.services SET is_active = false, updated_at = now()
    WHERE id = s_id AND is_active AND NOT is_deleted;
    RETURN s_id;
  END IF;

  IF s_id IS NULL THEN
    -- Déjà adossée à un service que la personne a publié elle-même : rien à créer.
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(c.evidence, '[]'::jsonb)) e
               WHERE e->>'kind' = 'service' AND e->>'url' LIKE '/services/%') THEN
      RETURN NULL;
    END IF;
    INSERT INTO public.services (
      title, description, provider_user_id, owner_type, owner_id, duration_minutes, price_amount,
      service_type, online_location_type, location_type, is_active, is_draft, source_capability_id
    ) VALUES (
      left(c.label, 120), nullif(btrim(coalesce(c.description, '')), ''), c.owner_id, 'USER', c.owner_id, 60, 0,
      'online_call', 'JITSI', 'online', true, false, c.id
    ) RETURNING id INTO s_id;
    s_deleted := false;
  ELSIF s_deleted THEN
    -- La personne a supprimé ce service : ne jamais le recréer.
    RETURN s_id;
  ELSE
    UPDATE public.services SET is_active = true, updated_at = now() WHERE id = s_id AND NOT is_active;
  END IF;

  url := '/services/' || s_id::text;
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(c.evidence, '[]'::jsonb)) e WHERE e->>'url' = url) THEN
    UPDATE public.capabilities
    SET evidence = coalesce(evidence, '[]'::jsonb) || jsonb_build_array(jsonb_build_object('kind', 'service', 'title', c.label, 'url', url))
    WHERE id = c.id;
  END IF;
  RETURN s_id;
END $$;
REVOKE ALL ON FUNCTION public.ensure_capability_service(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_capability_service(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.capabilities_service_sync()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- ensure_capability_service réécrit les preuves de la compétence : ne pas repartir de ce second passage.
  IF pg_trigger_depth() > 1 THEN RETURN NULL; END IF;
  PERFORM public.ensure_capability_service(NEW.id);
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS trg_capabilities_service_sync ON public.capabilities;
CREATE TRIGGER trg_capabilities_service_sync
  AFTER INSERT OR UPDATE OF status, category, evidence ON public.capabilities
  FOR EACH ROW EXECUTE FUNCTION public.capabilities_service_sync();

-- Compétence supprimée : son service se met en pause (le lien tombe ensuite avec ON DELETE SET NULL).
CREATE OR REPLACE FUNCTION public.capabilities_service_pause()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.services SET is_active = false, updated_at = now()
  WHERE source_capability_id = OLD.id AND is_active AND NOT is_deleted;
  RETURN OLD;
END $$;
DROP TRIGGER IF EXISTS trg_capabilities_service_pause ON public.capabilities;
CREATE TRIGGER trg_capabilities_service_pause
  BEFORE DELETE ON public.capabilities
  FOR EACH ROW EXECUTE FUNCTION public.capabilities_service_pause();

-- Service supprimé par la personne : la compétence ne pointe plus vers lui (sinon « Voir le service » mène à une
-- page supprimée).
CREATE OR REPLACE FUNCTION public.services_skill_unlink()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.source_capability_id IS NOT NULL AND NEW.is_deleted AND NOT OLD.is_deleted THEN
    UPDATE public.capabilities
    SET evidence = coalesce((SELECT jsonb_agg(e) FROM jsonb_array_elements(evidence) e
                             WHERE e->>'url' IS DISTINCT FROM '/services/' || NEW.id::text), '[]'::jsonb)
    WHERE id = NEW.source_capability_id;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS trg_services_skill_unlink ON public.services;
CREATE TRIGGER trg_services_skill_unlink
  AFTER UPDATE OF is_deleted ON public.services
  FOR EACH ROW EXECUTE FUNCTION public.services_skill_unlink();

-- Toute demande sur un service né d'une compétence attend la réponse de la personne : ni confirmation
-- automatique, ni lien d'appel, ni paiement, et le prestataire est celui du service.
CREATE OR REPLACE FUNCTION public.bookings_skill_service_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s public.services%ROWTYPE;
BEGIN
  SELECT * INTO s FROM public.services WHERE id = NEW.service_id;
  IF FOUND AND s.source_capability_id IS NOT NULL AND coalesce(s.price_amount, 0) = 0 THEN
    IF NOT s.is_active OR s.is_deleted THEN
      RAISE EXCEPTION 'Ce service est en pause.' USING ERRCODE = 'P0001';
    END IF;
    IF NEW.start_date_time IS NULL OR NEW.start_date_time < now() THEN
      RAISE EXCEPTION 'Proposez une date à venir.' USING ERRCODE = 'P0001';
    END IF;
    NEW.status := 'PENDING';
    NEW.payment_status := 'NOT_REQUIRED';
    NEW.amount := 0;
    NEW.call_url := NULL;
    NEW.provider_user_id := s.provider_user_id;
    NEW.requested_date_time := coalesce(NEW.requested_date_time, NEW.start_date_time);
    NEW.end_date_time := coalesce(NEW.end_date_time, NEW.start_date_time + make_interval(mins => coalesce(s.duration_minutes, 60)));
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_bookings_skill_service_guard ON public.bookings;
CREATE TRIGGER trg_bookings_skill_service_guard
  BEFORE INSERT ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.bookings_skill_service_guard();

-- Compétences déjà confirmées : leur service, une fois.
-- Reprise des compétences déjà confirmées retirée de ce passage (2026-12-11) : créer un service déclenche
-- xp_on_service_created, qui refuse toute écriture sans personne connectée (« Not authenticated »), donc la
-- boucle faisait échouer toute la transaction. À rejouer à part une fois décidé si ces services donnent l'XP.
-- DO $$
-- DECLARE r record;
-- BEGIN
--   FOR r IN SELECT id FROM public.capabilities
--            WHERE owner_type = 'profile' AND status = 'confirmed' AND category IN ('SKILLS', 'MENTORSHIP')
--   LOOP
--     PERFORM public.ensure_capability_service(r.id);
--   END LOOP;
-- END $$;


-- ============================================================
-- 4-20270114110000_territory_highlights_active_only.sql
-- ============================================================

-- 4/7 · migration 20270114110000_territory_highlights_active_only (fusionnée dans main le 11/12).

-- Résumé d'un territoire : n'afficher que ce qui vit vraiment.
-- Sur la Wallonie, 4 des 6 « guildes les plus actives » n'avaient ni quête en cours ni nouvelle :
-- elles remplissaient la liste faute de mieux. Une guilde, une quête ou un système naturel n'y figure
-- désormais que s'il a au moins un signal (quête en cours, nouvelle récente, participant, besoin
-- ouvert, quête ou allié rattaché) ; une section sans rien à montrer disparaît de la page.
-- Le reste de 20270108100000_territory_highlights.sql est inchangé.
CREATE OR REPLACE FUNCTION public.territory_highlights(p_territory_id uuid, p_limit integer DEFAULT 6)
RETURNS jsonb
LANGUAGE sql STABLE SET search_path = public AS $$
  WITH area AS (
    SELECT p_territory_id AS id
    UNION SELECT tc.descendant_id FROM public.territory_closure tc WHERE tc.ancestor_id = p_territory_id
  ),
  lim AS (SELECT LEAST(GREATEST(coalesce(p_limit, 6), 1), 12) AS n),
  live_quests AS (
    SELECT q.id, q.title, q.description, q.status::text AS status, q.cover_image_url, q.guild_id, q.updated_at
    FROM public.quests q
    WHERE NOT q.is_deleted AND NOT coalesce(q.is_draft, false)
      AND q.status::text NOT IN ('COMPLETED', 'CANCELLED', 'DRAFT')
  ),
  area_quests AS (
    SELECT DISTINCT lq.* FROM live_quests lq
    JOIN public.quest_territories qt ON qt.quest_id = lq.id
    WHERE qt.territory_id IN (SELECT id FROM area) AND NOT coalesce(qt.is_hidden, false)
  ),
  quest_scores AS (
    SELECT aq.*,
           (SELECT count(*) FROM public.quest_updates u
             WHERE u.quest_id = aq.id AND NOT coalesce(u.is_deleted, false) AND u.created_at > now() - interval '90 days')::int AS updates,
           (SELECT count(*) FROM public.quest_participants p WHERE p.quest_id = aq.id)::int AS participants,
           (SELECT count(*) FROM public.quest_needs n
             WHERE n.quest_id = aq.id AND upper(coalesce(n.status, 'OPEN')) IN ('OPEN', 'ACTIVE', 'IN_PROGRESS'))::int AS open_needs
    FROM area_quests aq
  ),
  area_guilds AS (
    SELECT DISTINCT g.id, g.name, g.logo_url, g.description, g.updated_at
    FROM public.guild_territories gt
    JOIN public.guilds g ON g.id = gt.guild_id
    WHERE gt.territory_id IN (SELECT id FROM area) AND NOT g.is_deleted AND NOT coalesce(g.is_draft, false)
  ),
  guild_scores AS (
    SELECT ag.*,
           (SELECT count(*) FROM live_quests lq WHERE lq.guild_id = ag.id)::int AS quests,
           (SELECT count(*) FROM public.quest_updates u JOIN live_quests lq ON lq.id = u.quest_id
             WHERE lq.guild_id = ag.id AND NOT coalesce(u.is_deleted, false) AND u.created_at > now() - interval '90 days')::int AS updates
    FROM area_guilds ag
  ),
  area_systems AS (
    SELECT ns.id, ns.name, ns.picture_url, ns.system_type::text AS system_type, ns.description
    FROM public.natural_systems ns
    WHERE NOT ns.is_deleted
      AND (ns.territory_id IN (SELECT id FROM area)
        OR EXISTS (SELECT 1 FROM public.natural_system_links l
                   WHERE l.natural_system_id = ns.id AND l.linked_type = 'territory' AND l.linked_id IN (SELECT id FROM area)))
  ),
  system_scores AS (
    SELECT s.*,
           (SELECT count(*) FROM public.natural_system_links l WHERE l.natural_system_id = s.id AND l.linked_type = 'quest')::int AS quests,
           (SELECT count(*) FROM public.natural_system_links l WHERE l.natural_system_id = s.id AND l.linked_type IN ('entity', 'user'))::int AS allies
    FROM area_systems s
  )
  SELECT jsonb_build_object(
    'guilds', coalesce((SELECT jsonb_agg(to_jsonb(x) - 'score') FROM (
        SELECT id, name, logo_url, left(description, 280) AS description, quests, updates, quests * 3 + updates AS score
        FROM guild_scores WHERE quests + updates > 0 ORDER BY quests * 3 + updates DESC, updated_at DESC NULLS LAST LIMIT (SELECT n FROM lim)) x), '[]'::jsonb),
    'quests', coalesce((SELECT jsonb_agg(to_jsonb(x) - 'score') FROM (
        SELECT qs.id, qs.title, left(qs.description, 220) AS description, qs.status, qs.cover_image_url,
               qs.updates, qs.participants, qs.open_needs,
               (SELECT g.name FROM public.guilds g WHERE g.id = qs.guild_id) AS guild_name,
               qs.updates * 3 + qs.participants * 2 + qs.open_needs AS score
        FROM quest_scores qs WHERE qs.updates + qs.participants + qs.open_needs > 0 ORDER BY qs.updates * 3 + qs.participants * 2 + qs.open_needs DESC, qs.updated_at DESC NULLS LAST
        LIMIT (SELECT n FROM lim)) x), '[]'::jsonb),
    'natural_systems', coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (
        SELECT id, name, picture_url, system_type, left(description, 160) AS description, quests, allies
        FROM system_scores WHERE quests + allies > 0 ORDER BY quests * 2 + allies DESC, name LIMIT (SELECT n FROM lim)) x), '[]'::jsonb)
  );
$$;
REVOKE ALL ON FUNCTION public.territory_highlights(uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.territory_highlights(uuid, integer) TO anon, authenticated, service_role;


-- ============================================================
-- 5-20270114120000_capabilities_translations.sql
-- ============================================================

-- 5/7 · migration 20270114120000_capabilities_translations (fusionnée dans main le 11/12).

-- Compétences traduites (demande de PA, 10/12) : chaque capacité garde son libellé d'origine (`label`, qui sert à
-- reconnaître une capacité déjà connue) et reçoit ses traductions, par langue de l'interface :
--   label_i18n = {"fr": "...", "en": "..."}, description_i18n = {"fr": "...", "en": "..."}.
-- Le moteur (opportunity-engine) les écrit en analysant et complète celles qui manquent (ajouts à la main compris) ;
-- l'écran affiche la langue de l'interface, sinon le libellé d'origine.
-- Retour arrière : supabase/rollbacks/20270114120000_capabilities_translations.sql

ALTER TABLE public.capabilities
  ADD COLUMN IF NOT EXISTS label_i18n jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS description_i18n jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.capabilities DROP CONSTRAINT IF EXISTS capabilities_i18n_objects;
ALTER TABLE public.capabilities ADD CONSTRAINT capabilities_i18n_objects
  CHECK (jsonb_typeof(label_i18n) = 'object' AND jsonb_typeof(description_i18n) = 'object');

-- Lecture colonne par colonne (jamais les vecteurs) : les traductions s'ajoutent à la liste.
GRANT SELECT (label_i18n, description_i18n) ON public.capabilities TO authenticated;


-- ============================================================
-- 6-20270114130000_quest_nature_methodology.sql
-- ============================================================

-- 6/7 · migration 20270114130000_quest_nature_methodology (fusionnée dans main le 11/12).

-- Quêtes « Méthodologie » (décision de PA, 9/12) : une nature de quête de plus, à côté d'Idée, Projet et Mission.
-- Ses quêtes publiques ou réservées aux membres (accès effectif, après classe et guilde) apparaissent aussi dans
-- l'onglet Formations ; les quêtes cachées ou réservées à une sélection n'y apparaissent jamais, même pour leur équipe.
-- Retour arrière : supabase/rollbacks/20270114130000_quest_nature_methodology.sql

ALTER TABLE public.quests DROP CONSTRAINT IF EXISTS quest_nature_valid;
-- NOT VALID : la règle s'applique à toute écriture, sans revalider d'anciennes lignes écrites avant elle.
ALTER TABLE public.quests ADD CONSTRAINT quest_nature_valid CHECK (quest_nature IN (
  'IDEA', 'PROJECT', 'MISSION', 'METHODOLOGY', 'ACTION', 'EVENT', 'LEARNING',
  'SERVICE', 'RESOURCE', 'FUNDING', 'PARTNERSHIP', 'CONTACT', 'PLACE'
)) NOT VALID;

-- SECURITY INVOKER : la lecture de quests garde ses règles (« Quest access: visible to its audience »),
-- donc une quête réservée aux membres n'apparaît qu'à qui peut la voir.
CREATE OR REPLACE FUNCTION public.methodology_quests(p_limit integer DEFAULT 60)
RETURNS TABLE (
  id uuid, title text, description text, cover_image_url text, status text,
  guild_id uuid, guild_name text, access_mode text, created_at timestamptz
)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT q.id, q.title, q.description, q.cover_image_url, q.status::text,
         q.guild_id, g.name, a.mode, q.created_at
  FROM quests q
  CROSS JOIN LATERAL (SELECT public.quest_effective_access(q.id)->>'mode' AS mode) a
  LEFT JOIN guilds g ON g.id = q.guild_id
  WHERE q.quest_nature = 'METHODOLOGY'
    AND NOT coalesce(q.is_deleted, false) AND NOT coalesce(q.is_draft, false)
    AND q.status::text <> 'CANCELLED'
    AND a.mode IN ('public', 'members')
  ORDER BY q.created_at DESC
  LIMIT least(greatest(coalesce(p_limit, 60), 1), 200)
$$;
REVOKE ALL ON FUNCTION public.methodology_quests(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.methodology_quests(integer) TO anon, authenticated, service_role;


-- ============================================================
-- 7-20270114140000_quest_meetings_managed_by_leads.sql
-- ============================================================

-- 7/7 · migration 20270114140000_quest_meetings_managed_by_leads (fusionnée dans main le 11/12).

-- Réunions de quête gérées par ses responsables (décision de PA du 9/12).
--
-- Avant : seule la personne qui avait créé la quête pouvait créer une réunion de quête, et personne (hors admins de
-- la plateforme) ne pouvait en programmer une date, la modifier, la clore ni gérer ses participants : ces règles ne
-- visaient que les réunions de guilde (rituals.guild_id). Une quête activée depuis le site n'avait donc qu'une
-- personne pour programmer ses réunions.
-- Maintenant, comme pour les réunions créées depuis le site (site_quest_meeting) : les responsables de la quête
-- (créateur, leads, coordination : is_quest_admin), tant qu'ils peuvent y écrire (quest_accepts_writes).
-- Réunions de guilde inchangées. Lecture inchangée (contenu de la quête).
-- Retour en arrière : supabase/rollbacks/20270114140000_quest_meetings_managed_by_leads.sql.

CREATE OR REPLACE FUNCTION public.quest_meeting_manager(_quest_id uuid, _user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _quest_id IS NOT NULL AND _user_id IS NOT NULL
     AND public.is_quest_admin(_quest_id, _user_id) AND public.quest_accepts_writes(_quest_id, _user_id)
$$;
REVOKE ALL ON FUNCTION public.quest_meeting_manager(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.quest_meeting_manager(uuid, uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS "Quest owners can create quest rituals" ON public.rituals;
DROP POLICY IF EXISTS "Quest leads create quest meetings" ON public.rituals;
CREATE POLICY "Quest leads create quest meetings" ON public.rituals FOR INSERT
  WITH CHECK (public.quest_meeting_manager(quest_id, auth.uid()) AND created_by_user_id = auth.uid());
DROP POLICY IF EXISTS "Quest leads update quest meetings" ON public.rituals;
CREATE POLICY "Quest leads update quest meetings" ON public.rituals FOR UPDATE
  USING (public.quest_meeting_manager(quest_id, auth.uid()))
  WITH CHECK (public.quest_meeting_manager(quest_id, auth.uid()));
DROP POLICY IF EXISTS "Quest leads delete quest meetings" ON public.rituals;
CREATE POLICY "Quest leads delete quest meetings" ON public.rituals FOR DELETE
  USING (public.quest_meeting_manager(quest_id, auth.uid()));

DROP POLICY IF EXISTS "Quest leads schedule quest meetings" ON public.ritual_occurrences;
CREATE POLICY "Quest leads schedule quest meetings" ON public.ritual_occurrences FOR INSERT
  WITH CHECK (public.quest_meeting_manager(public.ritual_quest_id(ritual_id), auth.uid()));
DROP POLICY IF EXISTS "Quest leads update quest meeting dates" ON public.ritual_occurrences;
CREATE POLICY "Quest leads update quest meeting dates" ON public.ritual_occurrences FOR UPDATE
  USING (public.quest_meeting_manager(public.ritual_quest_id(ritual_id), auth.uid()))
  WITH CHECK (public.quest_meeting_manager(public.ritual_quest_id(ritual_id), auth.uid()));
DROP POLICY IF EXISTS "Quest leads delete quest meeting dates" ON public.ritual_occurrences;
CREATE POLICY "Quest leads delete quest meeting dates" ON public.ritual_occurrences FOR DELETE
  USING (public.quest_meeting_manager(public.ritual_quest_id(ritual_id), auth.uid()));

DROP POLICY IF EXISTS "Quest leads manage quest meeting attendees" ON public.ritual_attendees;
CREATE POLICY "Quest leads manage quest meeting attendees" ON public.ritual_attendees FOR ALL
  USING (public.quest_meeting_manager(public.ritual_occurrence_quest_id(occurrence_id), auth.uid()))
  WITH CHECK (public.quest_meeting_manager(public.ritual_occurrence_quest_id(occurrence_id), auth.uid()));


