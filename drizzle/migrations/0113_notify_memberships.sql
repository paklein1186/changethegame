-- Notifications d'adhésions, rôles, invitations et candidatures : preuve exacte au lieu du lien générique.
--
-- Troisième lot thématique après la barrière send_notifications (décision de PA du
-- 2026-12-11 ; lots précédents : réservations, puis commentaires/votes/mentions).
-- Jusqu'ici, tout membre d'une guilde pouvait envoyer à n'importe quel autre membre
-- une notification « rôle modifié », « ajouté à la guilde », « candidature acceptée »…
-- avec le titre, le texte et le lien de son choix (règle « une entité en commun »).
-- Désormais les écrans nomment l'action, la base en fait la preuve et écrit le texte :
--   - notify_join_request(type, entité) : une candidature EN ATTENTE de l'appelant,
--     de moins de 15 minutes ; prévient les admins (hôtes pour un pod) ;
--   - notify_application_decision(type, candidature) : un admin de l'entité, sur une
--     candidature acceptée ou refusée ; prévient la personne (décision, ajout si elle est
--     membre, invitation à adhérer si la guilde propose une adhésion), une fois par candidature ;
--   - notify_unit_invite(type, entité, personne) : l'appelant administre l'entité (admin,
--     hôte pour un pod, responsable pour une quête : décision de PA du 2026-12-11, un simple
--     membre n'invite plus) ; texte, nom et lien viennent de la base ; préférence
--     « invitations » respectée ; une fois par semaine et par personne invitée ;
--     « ajouté à la guilde » seulement si un admin a vraiment ajouté la personne ;
--   - notify_role_changed(type, entité, personne) : un admin (hôte pour un pod) ; le rôle
--     annoncé est celui de la ligne d'adhésion, pas un texte du navigateur ;
--   - notify_role_assigned(rôle, personne) : un admin, sur une attribution de badge de
--     moins de 15 minutes, une fois par attribution ;
--   - notify_partnership_accepted(partenariat) : un admin de l'entité qui accepte, sur un
--     partenariat accepté ; prévient les admins de l'entité qui l'avait demandé, une fois ;
--   - notify_new_follower(personne) : un abonnement de l'appelant de moins de 15 minutes ;
--     une fois par mois et par abonné (suivre, ne plus suivre, suivre ne relance pas).
-- Ces onze types sortent de notification_client_types(), et une candidature ou une
-- invitation ne relie plus deux personnes dans notification_link_ok, un abonnement non
-- plus. Textes : mêmes clés
-- notif.* ; « invitation à adhérer » et « hôte du pod » reçoivent les leurs.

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

-- Nom et page d'une guilde, organisation, pod ou quête.
CREATE OR REPLACE FUNCTION public.notification_entity_label(p_type text, p_id uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(CASE upper(p_type)
    WHEN 'GUILD' THEN (SELECT name FROM guilds WHERE id = p_id)
    WHEN 'COMPANY' THEN (SELECT name FROM companies WHERE id = p_id)
    WHEN 'POD' THEN (SELECT name FROM pods WHERE id = p_id)
    WHEN 'QUEST' THEN (SELECT title FROM quests WHERE id = p_id) END, '')
$$;
CREATE OR REPLACE FUNCTION public.notification_entity_route(p_type text, p_id uuid)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE upper(p_type) WHEN 'GUILD' THEN '/guilds/' WHEN 'COMPANY' THEN '/companies/'
    WHEN 'POD' THEN '/pods/' WHEN 'QUEST' THEN '/quests/' END || p_id::text
$$;

-- Une demande d'adhésion que l'appelant vient de déposer.
CREATE OR REPLACE FUNCTION public.notify_join_request(p_entity_type text, p_entity_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_type text := upper(coalesce(p_entity_type, ''));
  v_app uuid;
  v_n int := 0;
  r record;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Sign in to send notifications' USING ERRCODE = '42501'; END IF;
  IF v_type NOT IN ('GUILD', 'COMPANY', 'POD') THEN RAISE EXCEPTION 'Unknown entity type %', p_entity_type USING ERRCODE = '22023'; END IF;
  v_app := CASE v_type
    WHEN 'GUILD' THEN (SELECT id FROM guild_applications WHERE guild_id = p_entity_id AND applicant_user_id = v_caller
                       AND status = 'PENDING' AND created_at > now() - interval '15 minutes' ORDER BY created_at DESC LIMIT 1)
    WHEN 'COMPANY' THEN (SELECT id FROM company_applications WHERE company_id = p_entity_id AND applicant_user_id = v_caller
                       AND status = 'PENDING' AND created_at > now() - interval '15 minutes' ORDER BY created_at DESC LIMIT 1)
    WHEN 'POD' THEN (SELECT id FROM pod_applications WHERE pod_id = p_entity_id AND applicant_user_id = v_caller
                       AND status = 'PENDING' AND created_at > now() - interval '15 minutes' ORDER BY created_at DESC LIMIT 1) END;
  IF v_app IS NULL THEN RAISE EXCEPTION 'No pending application to announce' USING ERRCODE = '42501'; END IF;

  FOR r IN
    SELECT user_id FROM guild_members WHERE v_type = 'GUILD' AND guild_id = p_entity_id AND upper(role::text) = 'ADMIN'
    UNION SELECT user_id FROM company_members WHERE v_type = 'COMPANY' AND company_id = p_entity_id AND upper(role::text) IN ('ADMIN', 'OWNER')
    UNION SELECT user_id FROM pod_members WHERE v_type = 'POD' AND pod_id = p_entity_id AND upper(role::text) = 'HOST'
  LOOP
    IF public.notification_write(v_caller, r.user_id,
         CASE v_type WHEN 'POD' THEN 'UNIT_NEW_POD_JOIN_REQUEST' ELSE 'UNIT_NEW_GUILD_JOIN_REQUEST' END, 'joinRequest',
         jsonb_build_object('entity', public.notification_entity_label(v_type, p_entity_id), 'applicant', public.notification_actor_name(v_caller)),
         v_type, p_entity_id::text, public.notification_entity_route(v_type, p_entity_id) || '?tab=members',
         jsonb_build_object('sourceId', v_app)) THEN
      v_n := v_n + 1;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('inserted', v_n);
END $$;

-- Une candidature que l'appelant, admin de l'entité, vient d'accepter ou de refuser.
CREATE OR REPLACE FUNCTION public.notify_application_decision(p_entity_type text, p_application_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_type text := upper(coalesce(p_entity_type, ''));
  v_entity uuid;
  v_applicant uuid;
  v_status text;
  v_label text;
  v_route text;
  v_data jsonb := jsonb_build_object('sourceId', p_application_id);
  v_n int := 0;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Sign in to send notifications' USING ERRCODE = '42501'; END IF;
  IF v_type = 'GUILD' THEN
    SELECT guild_id, applicant_user_id, upper(status) INTO v_entity, v_applicant, v_status FROM guild_applications WHERE id = p_application_id;
  ELSIF v_type = 'COMPANY' THEN
    SELECT company_id, applicant_user_id, upper(status) INTO v_entity, v_applicant, v_status FROM company_applications WHERE id = p_application_id;
  ELSIF v_type = 'POD' THEN
    SELECT pod_id, applicant_user_id, upper(status) INTO v_entity, v_applicant, v_status FROM pod_applications WHERE id = p_application_id;
  ELSE
    RAISE EXCEPTION 'Unknown entity type %', p_entity_type USING ERRCODE = '22023';
  END IF;
  IF v_entity IS NULL OR NOT coalesce(public.notification_entity_admin(v_type, v_entity, v_caller), false) THEN
    RAISE EXCEPTION 'Not allowed to announce this application' USING ERRCODE = '42501';
  END IF;
  IF v_status NOT IN ('APPROVED', 'REJECTED') THEN
    RAISE EXCEPTION 'Application is not decided' USING ERRCODE = '22023';
  END IF;

  v_label := public.notification_entity_label(v_type, v_entity);
  v_route := public.notification_entity_route(v_type, v_entity);
  IF public.notification_write(v_caller, v_applicant,
       CASE v_status WHEN 'APPROVED' THEN 'APPLICATION_APPROVED' ELSE 'APPLICATION_REJECTED' END,
       CASE v_status WHEN 'APPROVED' THEN 'applicationApproved' ELSE 'applicationRefused' END,
       jsonb_build_object('entity', v_label), v_type, v_entity::text, v_route, v_data) THEN
    v_n := v_n + 1;
  END IF;
  IF v_status = 'APPROVED' AND public.notification_in_entity(v_type, v_entity, v_applicant) THEN
    IF public.notification_write(v_caller, v_applicant, 'GUILD_MEMBER_ADDED', 'guildMemberAdded',
         jsonb_build_object('guild', v_label), v_type, v_entity::text, v_route, v_data) THEN
      v_n := v_n + 1;
    END IF;
    -- La guilde propose une adhésion avec cotisation : l'inviter à adhérer.
    IF v_type = 'GUILD' AND EXISTS (SELECT 1 FROM guilds WHERE id = v_entity
         AND (coalesce(euro_membership_enabled, false) OR coalesce(enable_membership, false))) THEN
      IF public.notification_write(v_caller, v_applicant, 'GUILD_MEMBERSHIP_INVITE', 'membershipInvite',
           jsonb_build_object('guild', v_label), 'GUILD', v_entity::text, v_route, v_data) THEN
        v_n := v_n + 1;
      END IF;
    END IF;
  END IF;
  RETURN jsonb_build_object('inserted', v_n);
END $$;

-- Une invitation par qui administre l'entité (et, si la personne vient d'être ajoutée, l'ajout à la guilde).
-- Décision de PA du 2026-12-11 : inviter est réservé aux admins, hôtes d'un pod et responsables d'une quête.
CREATE OR REPLACE FUNCTION public.notify_unit_invite(p_entity_type text, p_entity_id uuid, p_user_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_type text := upper(coalesce(p_entity_type, ''));
  v_label text;
  v_route text;
  v_n int := 0;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Sign in to send notifications' USING ERRCODE = '42501'; END IF;
  IF v_type NOT IN ('QUEST', 'GUILD', 'POD', 'COMPANY') THEN RAISE EXCEPTION 'Unknown entity type %', p_entity_type USING ERRCODE = '22023'; END IF;
  IF NOT coalesce(public.notification_entity_admin(v_type, p_entity_id, v_caller), false) THEN
    RAISE EXCEPTION 'Only an admin invites to this entity' USING ERRCODE = '42501';
  END IF;
  IF p_user_id IS NULL OR p_user_id = v_caller
     OR EXISTS (SELECT 1 FROM notification_preferences WHERE user_id = p_user_id AND notify_invitations_to_units = false) THEN
    RETURN jsonb_build_object('inserted', 0);
  END IF;

  v_label := public.notification_entity_label(v_type, p_entity_id);
  v_route := public.notification_entity_route(v_type, p_entity_id);
  -- Une invitation par semaine, par personne invitée et par entité.
  IF NOT EXISTS (SELECT 1 FROM notifications WHERE user_id = p_user_id AND type = 'USER_INVITED_TO_UNIT'
       AND related_entity_id = p_entity_id::text AND sender_user_id = v_caller AND created_at > now() - interval '7 days')
     AND public.notification_write(v_caller, p_user_id, 'USER_INVITED_TO_UNIT', 'invitedTo.' || lower(v_type),
       jsonb_build_object('inviter', public.notification_actor_name(v_caller), 'entity', v_label),
       v_type, p_entity_id::text, v_route) THEN
    v_n := v_n + 1;
  END IF;
  -- Ajouté à la guilde : la ligne d'adhésion existe.
  IF v_type = 'GUILD'
     AND EXISTS (SELECT 1 FROM guild_members WHERE guild_id = p_entity_id AND user_id = p_user_id)
     AND NOT EXISTS (SELECT 1 FROM notifications WHERE user_id = p_user_id AND type = 'GUILD_MEMBER_ADDED'
       AND related_entity_id = p_entity_id::text AND created_at > now() - interval '7 days')
     AND public.notification_write(v_caller, p_user_id, 'GUILD_MEMBER_ADDED', 'guildMemberAdded',
       jsonb_build_object('guild', v_label), 'GUILD', p_entity_id::text, v_route) THEN
    v_n := v_n + 1;
  END IF;
  RETURN jsonb_build_object('inserted', v_n);
END $$;

-- Un changement de rôle par un admin (hôte pour un pod) : le rôle est lu dans la ligne d'adhésion.
CREATE OR REPLACE FUNCTION public.notify_role_changed(p_entity_type text, p_entity_id uuid, p_user_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_type text := upper(coalesce(p_entity_type, ''));
  v_role text;
  v_label text;
  v_ok boolean;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Sign in to send notifications' USING ERRCODE = '42501'; END IF;
  IF v_type NOT IN ('GUILD', 'COMPANY', 'POD') THEN RAISE EXCEPTION 'Unknown entity type %', p_entity_type USING ERRCODE = '22023'; END IF;
  IF NOT coalesce(public.notification_entity_admin(v_type, p_entity_id, v_caller), false) THEN
    RAISE EXCEPTION 'Only an admin announces a role change' USING ERRCODE = '42501';
  END IF;
  v_role := upper(CASE v_type
    WHEN 'GUILD' THEN (SELECT role::text FROM guild_members WHERE guild_id = p_entity_id AND user_id = p_user_id LIMIT 1)
    WHEN 'COMPANY' THEN (SELECT role::text FROM company_members WHERE company_id = p_entity_id AND user_id = p_user_id LIMIT 1)
    WHEN 'POD' THEN (SELECT role::text FROM pod_members WHERE pod_id = p_entity_id AND user_id = p_user_id LIMIT 1) END);
  IF v_role IS NULL THEN RAISE EXCEPTION 'Not a member of this entity' USING ERRCODE = '22023'; END IF;
  IF p_user_id = v_caller OR EXISTS (SELECT 1 FROM notifications WHERE user_id = p_user_id AND sender_user_id = v_caller
       AND related_entity_id = p_entity_id::text AND type IN ('GUILD_ROLE_CHANGED', 'UNIT_CO_HOST_CHANGED')
       AND data->>'role' = v_role AND created_at > now() - interval '10 minutes') THEN
    RETURN jsonb_build_object('inserted', 0);
  END IF;

  v_label := public.notification_entity_label(v_type, p_entity_id);
  IF v_type = 'POD' THEN
    v_ok := public.notification_write(v_caller, p_user_id, 'UNIT_CO_HOST_CHANGED',
      CASE v_role WHEN 'HOST' THEN 'podHostGranted' ELSE 'podHostRemoved' END,
      jsonb_build_object('pod', v_label), 'POD', p_entity_id::text, public.notification_entity_route('POD', p_entity_id),
      jsonb_build_object('role', v_role));
  ELSE
    v_ok := public.notification_write(v_caller, p_user_id, 'GUILD_ROLE_CHANGED', 'guildRoleChanged',
      jsonb_build_object('guild', v_label, 'role', initcap(lower(v_role))), v_type, p_entity_id::text,
      public.notification_entity_route(v_type, p_entity_id), jsonb_build_object('role', v_role));
  END IF;
  RETURN jsonb_build_object('inserted', CASE WHEN v_ok THEN 1 ELSE 0 END);
END $$;

-- Un badge qu'un admin de l'entité vient d'attribuer.
CREATE OR REPLACE FUNCTION public.notify_role_assigned(p_role_id uuid, p_user_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  a record;
  v_type text;
  v_entity uuid;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Sign in to send notifications' USING ERRCODE = '42501'; END IF;
  SELECT emr.id, emr.created_at, er.name, er.entity_type, er.entity_id INTO a
    FROM entity_member_roles emr JOIN entity_roles er ON er.id = emr.entity_role_id
    WHERE emr.entity_role_id = p_role_id AND emr.user_id = p_user_id
    ORDER BY emr.created_at DESC LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'No role assignment to announce' USING ERRCODE = '42501'; END IF;
  v_type := upper(a.entity_type);
  v_entity := public.notification_uuid(a.entity_id::text);
  IF NOT coalesce(public.notification_entity_admin(v_type, v_entity, v_caller), false) THEN
    RAISE EXCEPTION 'Only an admin announces a role' USING ERRCODE = '42501';
  END IF;
  IF a.created_at < now() - interval '15 minutes' THEN
    RAISE EXCEPTION 'Role assignment too old to announce' USING ERRCODE = '22023';
  END IF;
  RETURN jsonb_build_object('inserted', CASE WHEN public.notification_write(v_caller, p_user_id, 'GUILD_ROLE_CHANGED', 'roleAssigned',
    jsonb_build_object('role', a.name), v_type, v_entity::text, public.notification_entity_route(v_type, v_entity),
    jsonb_build_object('sourceId', a.id)) THEN 1 ELSE 0 END);
END $$;

-- Un partenariat que l'appelant, admin de l'entité sollicitée, vient d'accepter.
CREATE OR REPLACE FUNCTION public.notify_partnership_accepted(p_partnership_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  p record;
  v_from text;
  v_to text;
  v_link text;
  v_n int := 0;
  r record;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Sign in to send notifications' USING ERRCODE = '42501'; END IF;
  SELECT * INTO p FROM partnerships WHERE id = p_partnership_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'No partnership to announce' USING ERRCODE = '42501'; END IF;
  v_from := upper(p.from_entity_type);
  v_to := upper(p.to_entity_type);
  IF NOT coalesce(public.notification_entity_admin(v_to, public.notification_uuid(p.to_entity_id::text), v_caller), false) THEN
    RAISE EXCEPTION 'Only the partner''s admin announces its answer' USING ERRCODE = '42501';
  END IF;
  IF upper(p.status) <> 'ACCEPTED' THEN RAISE EXCEPTION 'Partnership is not accepted' USING ERRCODE = '22023'; END IF;
  v_link := CASE v_from WHEN 'GUILD' THEN '/guilds/' || p.from_entity_id
    ELSE '/companies/' || p.from_entity_id || '?tab=partnerships' END;
  FOR r IN
    SELECT user_id FROM guild_members WHERE v_from = 'GUILD' AND guild_id::text = p.from_entity_id::text AND upper(role::text) = 'ADMIN'
    UNION SELECT user_id FROM company_members WHERE v_from = 'COMPANY' AND company_id::text = p.from_entity_id::text AND upper(role::text) IN ('ADMIN', 'OWNER')
  LOOP
    IF public.notification_write(v_caller, r.user_id, 'UNIT_PARTNERSHIP_ACCEPTED', 'partnershipAccepted',
         jsonb_build_object('partner', public.notification_entity_label(v_to, public.notification_uuid(p.to_entity_id::text))),
         v_from, p.from_entity_id::text, v_link, jsonb_build_object('sourceId', p.id)) THEN
      v_n := v_n + 1;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('inserted', v_n);
END $$;

-- Un abonnement que l'appelant vient de prendre à une personne.
CREATE OR REPLACE FUNCTION public.notify_new_follower(p_target_user_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_follow uuid;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Sign in to send notifications' USING ERRCODE = '42501'; END IF;
  SELECT id INTO v_follow FROM follows WHERE follower_id = v_caller AND upper(target_type::text) = 'USER'
    AND target_id::text = p_target_user_id::text AND created_at > now() - interval '15 minutes' LIMIT 1;
  IF v_follow IS NULL THEN RAISE EXCEPTION 'No new follow to announce' USING ERRCODE = '42501'; END IF;
  -- Suivre, ne plus suivre, suivre : une seule annonce par mois.
  IF p_target_user_id = v_caller OR EXISTS (SELECT 1 FROM notifications WHERE user_id = p_target_user_id
       AND type = 'FOLLOWER_NEW' AND sender_user_id = v_caller AND created_at > now() - interval '30 days') THEN
    RETURN jsonb_build_object('inserted', 0);
  END IF;
  RETURN jsonb_build_object('inserted', CASE WHEN public.notification_write(v_caller, p_target_user_id, 'FOLLOWER_NEW', 'newFollower',
    jsonb_build_object('actor', public.notification_actor_name(v_caller)), 'USER', v_caller::text, '/users/' || v_caller,
    jsonb_build_object('sourceId', v_follow)) THEN 1 ELSE 0 END);
END $$;

REVOKE ALL ON FUNCTION public.notification_entity_label(text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_partnership_accepted(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.notify_new_follower(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notify_partnership_accepted(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.notify_new_follower(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.notify_join_request(text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.notify_application_decision(text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.notify_unit_invite(text, uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.notify_role_changed(text, uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.notify_role_assigned(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notify_join_request(text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.notify_application_decision(text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.notify_unit_invite(text, uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.notify_role_changed(text, uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.notify_role_assigned(uuid, uuid) TO authenticated;

-- Les écrans n'envoient plus ces onze types par send_notifications.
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

-- Plus de lien générique par candidature, invitation ou abonnement : les fonctions ci-dessus en font la preuve.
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
