-- Annule 20270113170000_notify_economy.sql : remet les onze types d'économie et de contrats et le
-- lien générique par contribution dans la barrière send_notifications ; à n'utiliser qu'avec le
-- retour en arrière du code client.
DROP FUNCTION IF EXISTS public.notify_amendment_proposed(uuid);
DROP FUNCTION IF EXISTS public.notify_contract_declined(uuid);
DROP FUNCTION IF EXISTS public.notify_contract_signatories(uuid);
DROP FUNCTION IF EXISTS public.notify_contributor_exit(uuid);
DROP FUNCTION IF EXISTS public.notify_quest_distribution(uuid);
DROP FUNCTION IF EXISTS public.notify_quest_funded(uuid);
DROP FUNCTION IF EXISTS public.notify_contribution_logged(uuid);
DROP FUNCTION IF EXISTS public.notification_amount(numeric, numeric);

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
    ('newFollower', 'Nouvel abonné·e', '{{actor}} vous suit')
  ) AS v(k, ti, bo) WHERE v.k = p_key;
  IF title IS NULL THEN RAISE EXCEPTION 'Unknown notification text %', p_key; END IF;
  FOR kv IN SELECT e.key, e.value FROM jsonb_each_text(coalesce(p_params, '{}'::jsonb)) e LOOP
    title := replace(title, '{{' || kv.key || '}}', coalesce(kv.value, ''));
    body := replace(body, '{{' || kv.key || '}}', coalesce(kv.value, ''));
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.notification_client_types()
RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
  SELECT ARRAY[
    -- suivis
    'FOLLOWED_USER_NEW_POST', 'FOLLOWED_ENTITY_NEW_POST', 'FOLLOWED_USER_NEW_SERVICE', 'FOLLOWED_USER_NEW_COURSE',
    -- guildes, organisations, pods
    'POD_MESSAGE', 'ENTITY_NEW_DECISION',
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
    -- Une publication de l'expéditeur sur le mur du destinataire, un vote sur son sondage.
    OR EXISTS (SELECT 1 FROM feed_posts p WHERE p.id = v_rel AND p.author_user_id = p_sender
               AND upper(p.context_type) = 'USER' AND p.context_id = p_recipient)
    OR EXISTS (SELECT 1 FROM decision_poll_votes v JOIN decision_polls d ON d.id = v.poll_id
               WHERE v.user_id = p_sender AND d.created_by = p_recipient)
    -- Une contribution du destinataire à une quête de l'expéditeur.
    OR EXISTS (SELECT 1 FROM contribution_logs l WHERE l.user_id = p_recipient AND l.quest_id IS NOT NULL
               AND public.notification_in_entity('QUEST', l.quest_id, p_sender));
END $$;