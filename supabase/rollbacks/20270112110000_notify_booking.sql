-- Annule 20270112110000_notify_booking.sql : remet les types BOOKING_* et le lien générique
-- par réservation dans la barrière send_notifications ; à n'utiliser qu'avec le retour
-- en arrière du code client (les écrans rédigeaient alors eux-mêmes ces notifications).
DROP FUNCTION IF EXISTS public.notify_booking(uuid, text);

CREATE OR REPLACE FUNCTION public.notification_client_types()
RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
  SELECT ARRAY[
    -- réservations
    'BOOKING_REQUESTED', 'BOOKING_CONFIRMED', 'BOOKING_CANCELLED', 'BOOKING_UPDATED',
    -- commentaires, posts, mentions, suivis
    'COMMENT', 'UPVOTE', 'POST_UPVOTED', 'COMMENT_REPLY', 'USER_MENTIONED_IN_COMMENT', 'ENTITY_MENTIONED_IN_COMMENT',
    'BULK_MENTION_MEMBERS', 'BULK_MENTION_FOLLOWERS', 'FOLLOWER_NEW',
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
    -- Une réservation entre eux (demandeur, prestataire ou admin de l'unité prestataire).
    OR EXISTS (SELECT 1 FROM bookings b LEFT JOIN services s ON s.id = b.service_id
               WHERE coalesce(b.is_deleted, false) = false AND (
                 (b.requester_id = p_sender AND (b.provider_user_id = p_recipient OR s.provider_user_id = p_recipient
                    OR public.notification_entity_admin('GUILD', coalesce(b.provider_guild_id, s.provider_guild_id), p_recipient)
                    OR public.notification_entity_admin('COMPANY', b.company_id, p_recipient)
                    OR public.notification_entity_admin(s.owner_type, public.notification_uuid(s.owner_id), p_recipient)))
                 OR (b.requester_id = p_recipient AND (b.provider_user_id = p_sender OR s.provider_user_id = p_sender
                    OR public.notification_entity_admin('GUILD', coalesce(b.provider_guild_id, s.provider_guild_id), p_sender)
                    OR public.notification_entity_admin('COMPANY', b.company_id, p_sender)
                    OR public.notification_entity_admin(s.owner_type, public.notification_uuid(s.owner_id), p_sender)))))
    -- Une candidature du destinataire chez une entité que l'expéditeur administre.
    OR EXISTS (SELECT 1 FROM guild_applications a WHERE a.applicant_user_id = p_recipient AND public.notification_entity_admin('GUILD', a.guild_id, p_sender))
    OR EXISTS (SELECT 1 FROM company_applications a WHERE a.applicant_user_id = p_recipient AND public.notification_entity_admin('COMPANY', a.company_id, p_sender))
    OR EXISTS (SELECT 1 FROM pod_applications a WHERE a.applicant_user_id = p_recipient AND public.notification_entity_admin('POD', a.pod_id, p_sender))
    -- Un contenu du destinataire sur lequel l'expéditeur a agi.
    OR EXISTS (SELECT 1 FROM comment_upvotes u JOIN comments c ON c.id = u.comment_id
               WHERE c.id = v_rel AND u.user_id = p_sender AND c.author_id = p_recipient)
    OR EXISTS (SELECT 1 FROM comments c JOIN comments p ON p.id = c.parent_id
               WHERE c.id = v_rel AND c.author_id = p_sender AND p.author_id = p_recipient)
    OR EXISTS (SELECT 1 FROM post_upvotes u JOIN feed_posts p ON p.id = u.post_id
               WHERE p.id = v_rel AND u.user_id = p_sender AND p.author_user_id = p_recipient)
    OR EXISTS (SELECT 1 FROM feed_posts p WHERE p.id = v_rel AND p.author_user_id = p_sender
               AND upper(p.context_type) = 'USER' AND p.context_id = p_recipient)
    OR EXISTS (SELECT 1 FROM decision_poll_votes v JOIN decision_polls d ON d.id = v.poll_id
               WHERE v.user_id = p_sender AND d.created_by = p_recipient)
    -- Une mention récente du destinataire dans un commentaire de l'expéditeur.
    OR EXISTS (SELECT 1 FROM comment_mentions m JOIN comments c ON c.id = m.comment_id
               WHERE m.mentioned_user_id = p_recipient AND c.author_id = p_sender AND m.created_at > now() - interval '1 hour')
    -- Une contribution du destinataire à une quête de l'expéditeur.
    OR EXISTS (SELECT 1 FROM contribution_logs l WHERE l.user_id = p_recipient AND l.quest_id IS NOT NULL
               AND public.notification_in_entity('QUEST', l.quest_id, p_sender));
END $$;
