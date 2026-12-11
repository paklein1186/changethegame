-- Notifications de réservation : preuve exacte au lieu du lien générique.
--
-- Premier lot thématique après la barrière send_notifications
-- (20270112100000_notifications_send_barrier.sql, décision de PA du 2026-12-11).
-- Jusqu'ici les écrans rédigeaient eux-mêmes les notifications de réservation
-- (trois textes presque identiques) et notification_link_ok acceptait n'importe
-- quel type entre deux personnes liées par une réservation. Désormais :
--   - notify_booking(réservation, action) charge la réservation et son service,
--     vérifie que l'appelant est le demandeur ou le prestataire (personne, ou admin
--     de la guilde / organisation prestataire) selon ce que l'action exige, vérifie
--     que le statut de la réservation correspond à l'action, calcule lui-même les
--     destinataires et écrit les lignes avec sender_user_id ;
--   - une action ne prévient chaque destinataire qu'une fois par réservation, et le
--     plafond de 30 par heure vers une même personne reste appliqué ;
--   - les types BOOKING_* ne passent plus par send_notifications, et une réservation
--     ne relie plus deux personnes pour les autres types.
-- Les textes restent les textes anglais d'avant (ceux de src/lib/bookingNotification.ts) :
-- ils ne changeront qu'avec le lot « type + paramètres ».

CREATE OR REPLACE FUNCTION public.notify_booking(p_booking_id uuid, p_action text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_action text := lower(btrim(coalesce(p_action, '')));
  b bookings%ROWTYPE;
  s services%ROWTYPE;
  v_status text;
  v_guild uuid;
  v_company uuid;
  v_is_requester boolean;
  v_is_provider boolean;
  v_tz text;
  v_title text;
  v_name text;
  v_when text := '';
  v_price text := '';
  v_data jsonb;
  r record;
  v_type text;
  v_ntitle text;
  v_body text;
  v_inserted int := 0;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Sign in to send notifications' USING ERRCODE = '42501'; END IF;
  IF v_action NOT IN ('requested', 'accepted', 'declined', 'cancelled', 'completed') THEN
    RAISE EXCEPTION 'Unknown booking action %', coalesce(p_action, '(none)') USING ERRCODE = '22023';
  END IF;

  SELECT * INTO b FROM bookings WHERE id = p_booking_id AND coalesce(is_deleted, false) = false;
  IF NOT FOUND THEN RAISE EXCEPTION 'Booking not found' USING ERRCODE = '42501'; END IF;
  SELECT * INTO s FROM services WHERE id = b.service_id;

  -- L'unité prestataire : celle de la réservation, sinon celle du service.
  v_guild := coalesce(b.provider_guild_id, s.provider_guild_id,
                      CASE WHEN upper(s.owner_type) = 'GUILD' THEN public.notification_uuid(s.owner_id) END);
  v_company := coalesce(b.company_id,
                        CASE WHEN upper(s.owner_type) = 'COMPANY' THEN public.notification_uuid(s.owner_id) END);

  v_is_requester := b.requester_id = v_caller;
  v_is_provider := coalesce(v_caller = b.provider_user_id, false) OR coalesce(v_caller = s.provider_user_id, false)
    OR coalesce(public.notification_entity_admin('GUILD', v_guild, v_caller), false)
    OR coalesce(public.notification_entity_admin('COMPANY', v_company, v_caller), false);

  -- Qui peut annoncer quoi.
  IF NOT coalesce(CASE v_action
      WHEN 'requested' THEN v_is_requester
      WHEN 'cancelled' THEN v_is_requester OR v_is_provider
      ELSE v_is_provider END, false) THEN
    RAISE EXCEPTION 'Not allowed to announce this booking' USING ERRCODE = '42501';
  END IF;

  -- L'action doit correspondre à l'état réel de la réservation.
  v_status := upper(coalesce(b.status, ''));
  IF NOT coalesce(CASE v_action
      WHEN 'requested' THEN v_status NOT IN ('CANCELLED', 'DECLINED', 'COMPLETED')
      WHEN 'accepted' THEN v_status IN ('ACCEPTED', 'CONFIRMED')
      WHEN 'declined' THEN v_status IN ('DECLINED', 'CANCELLED')
      WHEN 'cancelled' THEN v_status IN ('CANCELLED', 'DECLINED')
      WHEN 'completed' THEN v_status = 'COMPLETED' END, false) THEN
    RAISE EXCEPTION 'Booking status % does not match action %', b.status, v_action USING ERRCODE = '22023';
  END IF;

  -- Textes (ceux d'avant). Heures dans le fuseau des disponibilités du prestataire.
  v_title := coalesce(nullif(btrim(s.title), ''), 'your session');
  SELECT coalesce(nullif(btrim(p.name), ''), 'Someone') INTO v_name FROM profiles p WHERE p.user_id = b.requester_id;
  v_name := coalesce(v_name, 'Someone');
  SELECT a.timezone INTO v_tz FROM availability_rules a
    WHERE a.provider_user_id = coalesce(b.provider_user_id, s.provider_user_id) AND a.is_active
    ORDER BY a.updated_at DESC LIMIT 1;
  IF v_tz IS NULL OR NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = v_tz) THEN v_tz := 'Europe/Paris'; END IF;
  IF b.start_date_time IS NOT NULL THEN
    v_when := E'\n📅 ' || to_char(b.start_date_time AT TIME ZONE v_tz, 'DD/MM/YYYY HH24:MI')
      || coalesce(' – ' || to_char(b.end_date_time AT TIME ZONE v_tz, 'HH24:MI'), '');
  END IF;
  IF coalesce(b.amount, 0) > 0 THEN
    v_price := E'\n🟩 ' || to_char(round(b.amount / 0.04), 'FM999,999,999,990') || ' Coins (≈ €' || trim_scale(b.amount)::text || ')';
  END IF;
  v_data := jsonb_build_object('bookingId', b.id, 'serviceTitle', s.title,
    'startDateTime', b.start_date_time, 'endDateTime', b.end_date_time,
    'amount', b.amount, 'currency', b.currency, 'callUrl', b.call_url);

  -- Destinataires, calculés ici : côté prestataire (personne + admins de l'unité) ou demandeur.
  FOR r IN
    WITH provider_side AS (
      SELECT b.provider_user_id AS user_id
      UNION SELECT s.provider_user_id
      UNION SELECT gm.user_id FROM guild_members gm
        WHERE gm.guild_id = v_guild AND upper(gm.role::text) IN ('ADMIN', 'OWNER')
      UNION SELECT cm.user_id FROM company_members cm
        WHERE cm.company_id = v_company AND upper(cm.role::text) IN ('ADMIN', 'OWNER')
    ), targets AS (
      -- Nouvelle demande : le côté prestataire, plus un récapitulatif pour le demandeur.
      SELECT p.user_id, 'requested' AS kind FROM provider_side p WHERE v_action = 'requested'
      UNION SELECT b.requester_id, CASE WHEN v_status = 'CONFIRMED' THEN 'confirmed' ELSE 'sent' END
        WHERE v_action = 'requested'
      -- Annulation par le demandeur : le côté prestataire.
      UNION SELECT p.user_id, 'cancelled' FROM provider_side p WHERE v_action = 'cancelled' AND v_is_requester
      -- Réponse du prestataire : le demandeur.
      UNION SELECT b.requester_id, v_action
        WHERE v_action IN ('accepted', 'declined', 'completed') OR (v_action = 'cancelled' AND NOT v_is_requester)
    )
    SELECT DISTINCT t.user_id, t.kind FROM targets t
    WHERE t.user_id IS NOT NULL
      -- Personne ne se prévient soi-même, sauf le récapitulatif du demandeur.
      AND (t.user_id <> v_caller OR t.kind IN ('confirmed', 'sent'))
  LOOP
    -- Une fois par action, réservation et destinataire.
    CONTINUE WHEN EXISTS (SELECT 1 FROM notifications n
      WHERE n.user_id = r.user_id AND n.related_entity_type = 'BOOKING' AND n.related_entity_id = b.id::text
        AND n.data->>'action' = r.kind);
    -- Plafond de la barrière : 30 par heure vers une même personne.
    CONTINUE WHEN r.user_id <> v_caller AND (SELECT count(*) FROM notifications n
      WHERE n.user_id = r.user_id AND n.sender_user_id = v_caller AND n.created_at > now() - interval '1 hour') >= 30;

    v_type := CASE r.kind WHEN 'requested' THEN 'BOOKING_REQUESTED'
      WHEN 'confirmed' THEN 'BOOKING_CONFIRMED' WHEN 'accepted' THEN 'BOOKING_CONFIRMED'
      WHEN 'declined' THEN 'BOOKING_CANCELLED' WHEN 'cancelled' THEN 'BOOKING_CANCELLED'
      ELSE 'BOOKING_UPDATED' END;
    v_ntitle := CASE r.kind WHEN 'requested' THEN 'New booking request'
      WHEN 'confirmed' THEN 'Booking confirmed ✅' WHEN 'sent' THEN 'Booking request sent'
      WHEN 'accepted' THEN 'Booking accepted' WHEN 'declined' THEN 'Booking declined'
      WHEN 'cancelled' THEN 'Booking cancelled' ELSE 'Booking ' || r.kind END;
    v_body := CASE r.kind
      WHEN 'requested' THEN v_name || ' requested "' || v_title || '"' || v_when || v_price
      WHEN 'confirmed' THEN 'Your session for "' || v_title || '" is confirmed' || v_when
      WHEN 'sent' THEN 'Your booking request for "' || v_title || '" was sent' || v_when || v_price
      WHEN 'accepted' THEN 'Your booking for "' || v_title || '" has been accepted' || v_when
      WHEN 'declined' THEN 'Your booking for "' || v_title || '" was declined'
      WHEN 'cancelled' THEN 'Booking for "' || v_title || '" was cancelled'
      ELSE 'Booking for "' || v_title || '" was ' || r.kind END;

    INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id, deep_link_url, data, sender_user_id)
    VALUES (r.user_id, v_type, v_ntitle, v_body, 'BOOKING', b.id::text, '/bookings/' || b.id,
            v_data || jsonb_build_object('action', r.kind), v_caller);
    v_inserted := v_inserted + 1;
  END LOOP;

  RETURN jsonb_build_object('inserted', v_inserted);
END $$;

REVOKE ALL ON FUNCTION public.notify_booking(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notify_booking(uuid, text) TO authenticated;

-- Les écrans n'envoient plus de BOOKING_* par send_notifications.
CREATE OR REPLACE FUNCTION public.notification_client_types()
RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
  SELECT ARRAY[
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

-- Plus de lien générique par réservation : notify_booking en fait la preuve exacte.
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
