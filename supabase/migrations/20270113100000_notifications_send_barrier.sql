-- Notifications : plus d'insertion directe depuis le navigateur.
--
-- La politique « Authenticated users can create notifications » (WITH CHECK (true))
-- laissait tout compte connecté écrire n'importe quel titre, texte et lien chez
-- n'importe qui : spam et hameçonnage, sans trace de l'expéditeur. Les écrans
-- passent désormais par send_notifications, qui :
--   - n'accepte que les types émis par les écrans et des liens internes ;
--   - enregistre l'expéditeur (notifications.sender_user_id) ;
--   - plafonne les envois (500 par appel, 2 000 par heure et par expéditeur,
--     30 par heure vers une même personne) et ignore un doublon de moins d'une minute ;
--   - n'écrit que vers une personne liée à l'expéditeur (notification_link_ok) :
--     soi-même, entité partagée, abonné, admins de l'entité concernée, réservation,
--     candidature, commentaire ou post sur lequel il a agi, mention, contribution…
-- C'est une barrière générique (décision de PA, 2026-12-11) : les lots suivants
-- la remplacent, thème par thème, par la preuve exacte de chaque action.
-- Les déclencheurs et fonctions SECURITY DEFINER et les fonctions edge (clé de
-- service) continuent d'écrire directement : ils ne passent pas par la politique.

ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS sender_user_id uuid;
CREATE INDEX IF NOT EXISTS notifications_sender_recent_idx
  ON public.notifications (sender_user_id, created_at) WHERE sender_user_id IS NOT NULL;

-- Texte → uuid, ou NULL s'il n'en est pas un (ids stockés en texte : follows, services.owner_id…).
-- En plpgsql : une fonction SQL serait dépliée et le cast évalué d'avance sur un texte constant.
CREATE OR REPLACE FUNCTION public.notification_uuid(p text)
RETURNS uuid LANGUAGE plpgsql IMMUTABLE AS $$
BEGIN
  IF p ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN RETURN p::uuid; END IF;
  RETURN NULL;
END $$;

-- Membre (ou créateur) d'une guilde, organisation, pod ou quête.
CREATE OR REPLACE FUNCTION public.notification_in_entity(p_type text, p_id uuid, p_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p_id IS NOT NULL AND p_user IS NOT NULL AND CASE upper(p_type)
    WHEN 'GUILD' THEN EXISTS (SELECT 1 FROM guild_members WHERE guild_id = p_id AND user_id = p_user)
      OR EXISTS (SELECT 1 FROM guilds WHERE id = p_id AND created_by_user_id = p_user)
    WHEN 'COMPANY' THEN EXISTS (SELECT 1 FROM company_members WHERE company_id = p_id AND user_id = p_user)
    WHEN 'POD' THEN EXISTS (SELECT 1 FROM pod_members WHERE pod_id = p_id AND user_id = p_user)
      OR EXISTS (SELECT 1 FROM pods WHERE id = p_id AND creator_id = p_user)
    WHEN 'QUEST' THEN EXISTS (SELECT 1 FROM quest_participants WHERE quest_id = p_id AND user_id = p_user)
      OR EXISTS (SELECT 1 FROM quests WHERE id = p_id AND created_by_user_id = p_user)
    ELSE false END
$$;

-- Admin (ou créateur, ou hôte) d'une guilde, organisation, pod ou quête.
CREATE OR REPLACE FUNCTION public.notification_entity_admin(p_type text, p_id uuid, p_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p_id IS NOT NULL AND p_user IS NOT NULL AND CASE upper(p_type)
    WHEN 'GUILD' THEN public.is_guild_admin(p_id, p_user)
      OR EXISTS (SELECT 1 FROM guilds WHERE id = p_id AND created_by_user_id = p_user)
    WHEN 'COMPANY' THEN public.is_company_admin(p_id, p_user)
    WHEN 'POD' THEN EXISTS (SELECT 1 FROM pod_members WHERE pod_id = p_id AND user_id = p_user AND upper(role::text) = 'HOST')
      OR EXISTS (SELECT 1 FROM pods WHERE id = p_id AND creator_id = p_user)
    WHEN 'QUEST' THEN public.is_quest_admin(p_id, p_user)
      OR EXISTS (SELECT 1 FROM quests WHERE id = p_id AND (created_by_user_id = p_user OR owner_id = p_user::text))
    ELSE false END
$$;

-- Les signalements vont aux admins de la plateforme.
CREATE OR REPLACE FUNCTION public.notification_report_types()
RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
  SELECT ARRAY['SYSTEM_ABUSE_REPORT', 'SYSTEM_BUG_REPORT', 'SYSTEM_NEW_USER', 'excerpt_report', 'distribution_concern']
$$;

-- Types qu'un écran peut envoyer. Les autres (crédits, CTG, adhésions, site…)
-- sont écrits par la base ou les fonctions serveur.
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

-- L'expéditeur est-il lié au destinataire ? Barrière générique : un lien suffit.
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

-- Seul chemin d'écriture des écrans. p_notifications : tableau d'objets
-- {user_id, type, title, body, related_entity_type, related_entity_id, deep_link_url, data}.
-- Une forme invalide refuse tout l'appel ; un destinataire sans lien est ignoré.
CREATE OR REPLACE FUNCTION public.send_notifications(p_notifications jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_sender uuid := auth.uid();
  v_row jsonb;
  v_user uuid;
  v_type text;
  v_title text;
  v_body text;
  v_rel_type text;
  v_rel_id text;
  v_link text;
  v_data jsonb;
  v_recent int;
  v_inserted int := 0;
  v_refused int := 0;
BEGIN
  IF v_sender IS NULL THEN RAISE EXCEPTION 'Sign in to send notifications' USING ERRCODE = '42501'; END IF;
  IF jsonb_typeof(p_notifications) <> 'array' THEN RAISE EXCEPTION 'Expected an array of notifications' USING ERRCODE = '22023'; END IF;
  IF jsonb_array_length(p_notifications) > 500 THEN RAISE EXCEPTION 'At most 500 notifications per call' USING ERRCODE = '22023'; END IF;

  SELECT count(*) INTO v_recent FROM notifications
    WHERE sender_user_id = v_sender AND user_id <> v_sender AND created_at > now() - interval '1 hour';

  FOR v_row IN SELECT value FROM jsonb_array_elements(p_notifications) LOOP
    IF jsonb_typeof(v_row) <> 'object' THEN RAISE EXCEPTION 'Each notification is an object' USING ERRCODE = '22023'; END IF;
    BEGIN
      v_user := (v_row->>'user_id')::uuid;
    EXCEPTION WHEN invalid_text_representation THEN
      RAISE EXCEPTION 'Invalid user_id' USING ERRCODE = '22023';
    END;
    v_type := v_row->>'type';
    v_title := v_row->>'title';
    v_body := nullif(v_row->>'body', '');
    v_rel_type := nullif(v_row->>'related_entity_type', '');
    v_rel_id := nullif(v_row->>'related_entity_id', '');
    v_link := nullif(v_row->>'deep_link_url', '');
    v_data := CASE WHEN jsonb_typeof(v_row->'data') = 'object' THEN v_row->'data' END;

    IF v_user IS NULL THEN RAISE EXCEPTION 'Missing user_id' USING ERRCODE = '22023'; END IF;
    IF v_type IS NULL OR NOT (v_type = ANY (public.notification_client_types())) THEN
      RAISE EXCEPTION 'Notification type % cannot be sent from the app', coalesce(v_type, '(none)') USING ERRCODE = '22023';
    END IF;
    IF v_title IS NULL OR btrim(v_title) = '' OR length(v_title) > 300 THEN RAISE EXCEPTION 'Invalid title' USING ERRCODE = '22023'; END IF;
    IF length(coalesce(v_body, '')) > 2000 THEN RAISE EXCEPTION 'Body too long' USING ERRCODE = '22023'; END IF;
    IF length(coalesce(v_rel_type, '')) > 60 OR length(coalesce(v_rel_id, '')) > 100 THEN RAISE EXCEPTION 'Invalid related entity' USING ERRCODE = '22023'; END IF;
    IF v_link IS NOT NULL AND (length(v_link) > 500 OR v_link !~ '^/' OR v_link ~ '^/[/\\]' OR v_link ~ '[\\[:cntrl:]]') THEN
      RAISE EXCEPTION 'Links must be internal paths' USING ERRCODE = '22023';
    END IF;
    IF v_data IS NOT NULL AND length(v_data::text) > 8000 THEN RAISE EXCEPTION 'Data too large' USING ERRCODE = '22023'; END IF;

    IF v_user <> v_sender AND (
         v_recent >= 2000
         OR NOT public.notification_link_ok(v_sender, v_user, v_type, v_rel_type, v_rel_id)
         OR (SELECT count(*) FROM notifications WHERE user_id = v_user AND sender_user_id = v_sender
               AND created_at > now() - interval '1 hour') >= 30) THEN
      v_refused := v_refused + 1;
      CONTINUE;
    END IF;
    -- Doublon de moins d'une minute (même destinataire, type, objet et expéditeur).
    IF v_rel_id IS NOT NULL AND EXISTS (SELECT 1 FROM notifications WHERE related_entity_id = v_rel_id AND type = v_type
         AND user_id = v_user AND sender_user_id = v_sender AND created_at > now() - interval '1 minute') THEN
      CONTINUE;
    END IF;

    INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id, deep_link_url, data, sender_user_id)
    VALUES (v_user, v_type, v_title, v_body, v_rel_type, v_rel_id, v_link, v_data, v_sender);
    v_inserted := v_inserted + 1;
    IF v_user <> v_sender THEN v_recent := v_recent + 1; END IF;
  END LOOP;

  RETURN jsonb_build_object('inserted', v_inserted, 'refused', v_refused);
END $$;

REVOKE ALL ON FUNCTION public.notification_in_entity(text, uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notification_entity_admin(text, uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notification_link_ok(uuid, uuid, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.send_notifications(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_notifications(jsonb) TO authenticated;

-- Partenariat proposé : le déclencheur prévient aussi les admins d'une organisation
-- (rôles « admin » / « owner » en minuscules) ; l'écran ne double plus cette notification.
CREATE OR REPLACE FUNCTION public.notify_partnership_proposed()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _admin RECORD;
  _from_name TEXT;
  _to_name TEXT;
  _deep_link TEXT;
BEGIN
  IF NEW.status != 'PENDING' THEN RETURN NEW; END IF;

  -- Resolve from-entity name
  IF NEW.from_entity_type = 'GUILD' THEN
    SELECT name INTO _from_name FROM guilds WHERE id = NEW.from_entity_id;
  ELSIF NEW.from_entity_type = 'COMPANY' THEN
    SELECT name INTO _from_name FROM companies WHERE id = NEW.from_entity_id;
  END IF;

  -- Resolve to-entity name and admins
  IF NEW.to_entity_type = 'GUILD' THEN
    SELECT name INTO _to_name FROM guilds WHERE id = NEW.to_entity_id;
    _deep_link := '/guilds/' || NEW.to_entity_id;

    FOR _admin IN
      SELECT user_id FROM guild_members
      WHERE guild_id = NEW.to_entity_id AND role = 'ADMIN'
    LOOP
      INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id, deep_link_url)
      VALUES (
        _admin.user_id,
        'PARTNERSHIP_PROPOSED',
        'New partnership proposal',
        '"' || COALESCE(_from_name, 'An entity') || '" wants to partner with "' || COALESCE(_to_name, 'your guild') || '"',
        NEW.to_entity_type,
        NEW.to_entity_id::text,
        _deep_link
      );
    END LOOP;

  ELSIF NEW.to_entity_type = 'COMPANY' THEN
    SELECT name INTO _to_name FROM companies WHERE id = NEW.to_entity_id;
    _deep_link := '/companies/' || NEW.to_entity_id;

    FOR _admin IN
      SELECT user_id FROM company_members
      WHERE company_id = NEW.to_entity_id AND upper(role) IN ('ADMIN', 'OWNER')
    LOOP
      INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id, deep_link_url)
      VALUES (
        _admin.user_id,
        'PARTNERSHIP_PROPOSED',
        'New partnership proposal',
        '"' || COALESCE(_from_name, 'An entity') || '" wants to partner with "' || COALESCE(_to_name, 'your organization') || '"',
        NEW.to_entity_type,
        NEW.to_entity_id::text,
        _deep_link
      );
    END LOOP;
  END IF;

  RETURN NEW;
END;
$$;

-- La porte : plus aucune insertion directe par un compte connecté.
DROP POLICY IF EXISTS "Authenticated users can create notifications" ON public.notifications;
DROP POLICY IF EXISTS "Users or system can create notifications" ON public.notifications;
DROP POLICY IF EXISTS "System can create notifications" ON public.notifications;
