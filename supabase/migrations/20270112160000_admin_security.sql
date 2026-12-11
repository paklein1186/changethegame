-- Super admin, lot 1 (audit du 11/12, décisions de PA) : sécurité et pannes.
--  1. Rôles : plus d'écriture directe dans user_roles ; seul set_user_role (superadmins, garde le dernier) les change.
--  2. Libellés d'expéditeur : une conversation ou un message signé « changethegame » ou au nom d'une guilde ne vient
--     que de quelqu'un qui en a le droit (superadmin, admin de la guilde) ou du code de la base.
--  3. Message groupé : envoyé par send_broadcast (superadmins pour la plateforme, admins pour les membres de leur
--     guilde) ; les écrans le faisaient eux-mêmes, et le message n'arrivait qu'au premier destinataire.
--  4. Alertes des admins de la plateforme : nouvel inscrit écrit par la base à la création du profil ; signalements
--     et bugs par notify_platform_admins, car un membre ne peut pas lire user_roles pour trouver les admins.

-- ── 1. Rôles ─────────────────────────────────────────────────────────────────────────────────────────────────────
-- « Admins can manage roles » (FOR ALL) laissait un admin s'accorder superadmin par l'API. On retire toute règle
-- d'écriture, y compris celles qu'une migration Lovable aurait ajoutées sous un autre nom ; la lecture reste.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT policyname FROM pg_policies
           WHERE schemaname = 'public' AND tablename = 'user_roles' AND cmd IN ('INSERT', 'UPDATE', 'DELETE', 'ALL')
  LOOP
    EXECUTE format('DROP POLICY %I ON public.user_roles', r.policyname);
  END LOOP;
END $$;

-- ── 2. Libellés d'expéditeur ─────────────────────────────────────────────────────────────────────────────────────
-- Exemptés : la clé de service (pas d'utilisateur : Pulse, fonctions serveur) et le code de la base appelé depuis un
-- autre déclencheur (réponses à un message groupé renvoyées à l'expéditeur, pg_trigger_depth() > 1).
CREATE OR REPLACE FUNCTION public.guard_conversation_sender()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_type text := lower(coalesce(NEW.sender_entity_type, ''));
  v_guild uuid;
  v_guild_name text;
BEGIN
  IF v_uid IS NULL OR pg_trigger_depth() > 1 THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE'
     AND NEW.sender_label IS NOT DISTINCT FROM OLD.sender_label
     AND NEW.sender_entity_type IS NOT DISTINCT FROM OLD.sender_entity_type
     AND NEW.sender_entity_id IS NOT DISTINCT FROM OLD.sender_entity_id THEN
    RETURN NEW;
  END IF;
  -- Une fois écrit, l'expéditeur d'une conversation ne change plus (un participant pouvait le réécrire).
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'sender_locked' USING ERRCODE = '42501';
  END IF;

  IF NEW.sender_label IS NULL AND v_type IN ('', 'introduction') THEN RETURN NEW; END IF;

  IF v_type = 'platform' THEN
    IF public.has_role(v_uid, 'superadmin') THEN RETURN NEW; END IF;
  ELSIF v_type = 'guild' THEN
    BEGIN v_guild := NEW.sender_entity_id::uuid; EXCEPTION WHEN others THEN v_guild := NULL; END;
    SELECT g.name INTO v_guild_name FROM guilds g WHERE g.id = v_guild;
    IF v_guild IS NOT NULL AND (NEW.sender_label IS NULL OR NEW.sender_label = v_guild_name) AND (
         public.is_guild_admin(v_guild, v_uid)
         -- message_guild : la conversation d'une personne avec la boîte de la guilde (la colonne est refusée aux écrans).
         OR NEW.guild_inbox_id = v_guild) THEN
      RETURN NEW;
    END IF;
  END IF;
  RAISE EXCEPTION 'sender_not_allowed' USING ERRCODE = '42501';
END $$;

DROP TRIGGER IF EXISTS guard_conversation_sender ON public.conversations;
CREATE TRIGGER guard_conversation_sender
  BEFORE INSERT OR UPDATE OF sender_label, sender_entity_type, sender_entity_id ON public.conversations
  FOR EACH ROW EXECUTE FUNCTION public.guard_conversation_sender();

-- Un message signé reprend le libellé de sa conversation, écrit par la personne qui l'a ouverte (vérifiée ci-dessus) ;
-- jamais dans la boîte d'une guilde, où la personne qui écrit n'est pas la guilde.
CREATE OR REPLACE FUNCTION public.guard_message_sender_label()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR pg_trigger_depth() > 1 OR NEW.sender_label IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND NEW.sender_label IS NOT DISTINCT FROM OLD.sender_label THEN RETURN NEW; END IF;
  IF EXISTS (SELECT 1 FROM conversations c
             WHERE c.id = NEW.conversation_id AND c.sender_label = NEW.sender_label
               AND c.created_by = NEW.sender_id AND c.guild_inbox_id IS NULL) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'sender_label_not_allowed' USING ERRCODE = '42501';
END $$;

DROP TRIGGER IF EXISTS guard_message_sender_label ON public.direct_messages;
CREATE TRIGGER guard_message_sender_label
  BEFORE INSERT OR UPDATE OF sender_label ON public.direct_messages
  FOR EACH ROW EXECUTE FUNCTION public.guard_message_sender_label();

-- ── 3. Message groupé ────────────────────────────────────────────────────────────────────────────────────────────
-- Une conversation par destinataire, avec le message, et une à part pour l'expéditeur, où forward_broadcast_reply
-- recopie les réponses. Avant, l'expéditeur partageait celle du premier destinataire : chaque réponse y était
-- recopiée, ce qui relançait la copie sans fin, et la réponse échouait. Rend une ligne par destinataire servi, pour
-- que l'écran demande l'e-mail de chacun à send-dm-notification.
CREATE OR REPLACE FUNCTION public.send_broadcast(
  p_sender_type text, p_guild_id uuid, p_subject text, p_content text, p_recipient_ids uuid[],
  p_link_url text DEFAULT NULL, p_attachment_url text DEFAULT NULL, p_attachment_name text DEFAULT NULL,
  p_audience jsonb DEFAULT '[]'::jsonb)
RETURNS TABLE (broadcast_id uuid, recipient_id uuid, conversation_id uuid, message_id uuid)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_type text := lower(coalesce(p_sender_type, ''));
  v_label text;
  v_entity uuid;
  v_body text := btrim(coalesce(p_content, ''));
  v_subject text := nullif(btrim(coalesce(p_subject, '')), '');
  v_ids uuid[];
  v_bid uuid;
  v_conv uuid;
  v_msg uuid;
  v_first uuid;
  v_rid uuid;
  v_sent int := 0;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501'; END IF;
  IF length(v_body) = 0 OR length(v_body) > 10000 THEN RAISE EXCEPTION 'invalid_message' USING ERRCODE = '22023'; END IF;

  IF v_type = 'platform' THEN
    IF NOT public.has_role(v_uid, 'superadmin') THEN RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501'; END IF;
    v_label := 'changethegame';
    -- Toute personne inscrite, sauf soi.
    SELECT array_agg(DISTINCT p.user_id) INTO v_ids
    FROM profiles p WHERE p.user_id = ANY (coalesce(p_recipient_ids, '{}')) AND p.user_id <> v_uid;
  ELSIF v_type = 'guild' THEN
    IF p_guild_id IS NULL OR NOT public.is_guild_admin(p_guild_id, v_uid) THEN
      RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
    END IF;
    SELECT g.name INTO v_label FROM guilds g WHERE g.id = p_guild_id AND NOT coalesce(g.is_deleted, false);
    IF v_label IS NULL THEN RAISE EXCEPTION 'unknown_guild' USING ERRCODE = '22023'; END IF;
    v_entity := p_guild_id;
    -- Une guilde n'écrit qu'à ses membres.
    SELECT array_agg(DISTINCT gm.user_id) INTO v_ids
    FROM guild_members gm WHERE gm.guild_id = p_guild_id AND gm.user_id = ANY (coalesce(p_recipient_ids, '{}')) AND gm.user_id <> v_uid;
    -- Contre l'abus : 5 envois groupés par guilde et par jour.
    IF (SELECT count(*) FROM broadcast_messages b
        WHERE b.sender_entity_type = 'guild' AND b.sender_entity_id = p_guild_id AND b.created_at > now() - interval '1 day') >= 5 THEN
      RAISE EXCEPTION 'too_many_broadcasts' USING ERRCODE = '22023';
    END IF;
  ELSE
    RAISE EXCEPTION 'invalid_sender' USING ERRCODE = '22023';
  END IF;

  IF coalesce(array_length(v_ids, 1), 0) = 0 THEN RAISE EXCEPTION 'no_recipients' USING ERRCODE = '22023'; END IF;
  IF array_length(v_ids, 1) > 5000 THEN RAISE EXCEPTION 'too_many_recipients' USING ERRCODE = '22023'; END IF;

  INSERT INTO broadcast_messages (sender_user_id, sender_label, sender_entity_type, sender_entity_id, subject, content,
    link_url, attachment_url, attachment_name, audience_segments, total_recipients)
  VALUES (v_uid, v_label, v_type, v_entity, v_subject, v_body, nullif(btrim(coalesce(p_link_url, '')), ''),
    nullif(btrim(coalesce(p_attachment_url, '')), ''), nullif(btrim(coalesce(p_attachment_name, '')), ''),
    coalesce(p_audience, '[]'::jsonb), array_length(v_ids, 1))
  RETURNING id INTO v_bid;

  -- La copie de l'expéditeur : il y voit son envoi une fois, puis les réponses.
  INSERT INTO conversations (title, is_group, created_by, sender_label, sender_entity_type, sender_entity_id)
  VALUES (coalesce(v_subject, v_label), false, v_uid, v_label, v_type, v_entity::text)
  RETURNING id INTO v_first;
  INSERT INTO conversation_participants (conversation_id, user_id) VALUES (v_first, v_uid);
  INSERT INTO direct_messages (conversation_id, sender_id, content, sender_label) VALUES (v_first, v_uid, v_body, v_label);

  FOREACH v_rid IN ARRAY v_ids LOOP
    INSERT INTO conversations (title, is_group, created_by, sender_label, sender_entity_type, sender_entity_id)
    VALUES (coalesce(v_subject, v_label), false, v_uid, v_label, v_type, v_entity::text)
    RETURNING id INTO v_conv;
    INSERT INTO conversation_participants (conversation_id, user_id) VALUES (v_conv, v_rid);
    INSERT INTO direct_messages (conversation_id, sender_id, content, sender_label)
    VALUES (v_conv, v_uid, v_body, v_label) RETURNING id INTO v_msg;
    INSERT INTO broadcast_recipients (broadcast_id, user_id, status, conversation_id, delivered_at)
    VALUES (v_bid, v_rid, 'sent', v_conv, now());
    v_sent := v_sent + 1;
    broadcast_id := v_bid; recipient_id := v_rid; conversation_id := v_conv; message_id := v_msg;
    RETURN NEXT;
  END LOOP;

  UPDATE broadcast_messages SET total_sent = v_sent, total_failed = 0, sender_conversation_id = v_first WHERE id = v_bid;
END $$;
REVOKE ALL ON FUNCTION public.send_broadcast(text, uuid, text, text, uuid[], text, text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_broadcast(text, uuid, text, text, uuid[], text, text, text, jsonb) TO authenticated;

-- Recopie des réponses : jamais depuis la conversation de l'expéditeur elle-même, ni depuis une recopie (les envois
-- d'avant ce lot partagent encore cette conversation avec leur premier destinataire).
CREATE OR REPLACE FUNCTION public.forward_broadcast_reply()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_sender_conv uuid;
  v_sender uuid;
  v_name text;
BEGIN
  IF pg_trigger_depth() > 1 THEN RETURN NEW; END IF;
  SELECT bm.sender_conversation_id, bm.sender_user_id INTO v_sender_conv, v_sender
  FROM broadcast_recipients br JOIN broadcast_messages bm ON bm.id = br.broadcast_id
  WHERE br.conversation_id = NEW.conversation_id
  LIMIT 1;
  IF v_sender_conv IS NULL OR NEW.sender_id = v_sender OR NEW.conversation_id = v_sender_conv THEN RETURN NEW; END IF;
  SELECT coalesce(nullif(btrim(p.name), ''), 'Quelqu''un') INTO v_name FROM profiles p WHERE p.user_id = NEW.sender_id;
  INSERT INTO direct_messages (conversation_id, sender_id, content, sender_label)
  VALUES (v_sender_conv, NEW.sender_id, '💬 **' || coalesce(v_name, 'Quelqu''un') || '** :' || E'\n' || NEW.content, v_name);
  UPDATE conversations SET updated_at = now() WHERE id = v_sender_conv;
  RETURN NEW;
END $$;

-- Les écrans n'écrivent plus les envois groupés eux-mêmes.
DROP POLICY IF EXISTS "Senders can insert broadcasts" ON public.broadcast_messages;
DROP POLICY IF EXISTS "System can insert broadcast recipients" ON public.broadcast_recipients;

-- ── 4. Alertes des admins de la plateforme ───────────────────────────────────────────────────────────────────────
-- Nouvel inscrit : écrit par la base pour tout profil créé (l'écran ne l'envoyait qu'à la fin de l'accueil, et ne
-- trouvait aucun admin). Les comptes de la démo FEVE n'alertent personne. Une alerte ne fait jamais échouer
-- une inscription.
CREATE OR REPLACE FUNCTION public.alert_admins_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_email text;
  v_name text := coalesce(nullif(btrim(NEW.name), ''), 'Une personne');
BEGIN
  BEGIN
    SELECT u.email INTO v_email FROM auth.users u WHERE u.id = NEW.user_id;
    IF lower(coalesce(v_email, '')) LIKE 'demo+%@changethegame.xyz' THEN RETURN NEW; END IF;
    INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id, deep_link_url, data)
    SELECT DISTINCT r.user_id, 'SYSTEM_NEW_USER', 'Nouvelle personne inscrite', v_name || ' vient de s''inscrire.',
      'USER', NEW.user_id::text, '/admin/community/users',
      jsonb_build_object('i18n', jsonb_build_object('key', 'newUser', 'params', jsonb_build_object('name', v_name)))
    FROM user_roles r
    LEFT JOIN notification_preferences np ON np.user_id = r.user_id
    WHERE r.role::text IN ('admin', 'superadmin') AND r.user_id <> NEW.user_id
      AND coalesce(np.notify_new_user_registrations, true);
  EXCEPTION WHEN others THEN
    RAISE WARNING 'alert_admins_new_user: %', SQLERRM;
  END;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS alert_admins_new_user ON public.profiles;
CREATE TRIGGER alert_admins_new_user AFTER INSERT ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.alert_admins_new_user();

-- Signalements, bugs, extraits, répartitions : la base choisit les destinataires (admins de la plateforme, ou
-- superadmins seulement pour les répartitions contestées, qui sont confidentielles) et respecte leurs préférences.
-- Liens internes seulement, 10 alertes par heure et par personne.
CREATE OR REPLACE FUNCTION public.notify_platform_admins(
  p_type text, p_title text, p_body text DEFAULT NULL, p_link text DEFAULT NULL,
  p_rel_type text DEFAULT NULL, p_rel_id text DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_link text := nullif(btrim(coalesce(p_link, '')), '');
  v_count int;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501'; END IF;
  IF p_type NOT IN ('SYSTEM_ABUSE_REPORT', 'SYSTEM_BUG_REPORT', 'excerpt_report', 'distribution_concern') THEN
    RAISE EXCEPTION 'invalid_type' USING ERRCODE = '22023';
  END IF;
  IF length(btrim(coalesce(p_title, ''))) = 0 THEN RAISE EXCEPTION 'invalid_title' USING ERRCODE = '22023'; END IF;
  IF v_link IS NOT NULL AND (v_link NOT LIKE '/%' OR v_link LIKE '//%') THEN
    RAISE EXCEPTION 'invalid_link' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) FROM notifications n
      WHERE n.sender_user_id = v_uid AND n.type IN ('SYSTEM_ABUSE_REPORT', 'SYSTEM_BUG_REPORT', 'excerpt_report', 'distribution_concern')
        AND n.created_at > now() - interval '1 hour') >= 10 THEN
    RAISE EXCEPTION 'too_many_alerts' USING ERRCODE = '22023';
  END IF;

  INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id, deep_link_url, sender_user_id)
  SELECT DISTINCT r.user_id, p_type, left(btrim(p_title), 200), left(p_body, 1000), p_rel_type, p_rel_id, v_link, v_uid
  FROM user_roles r
  LEFT JOIN notification_preferences np ON np.user_id = r.user_id
  WHERE r.role::text = ANY (CASE WHEN p_type = 'distribution_concern' THEN ARRAY['superadmin'] ELSE ARRAY['admin', 'superadmin'] END)
    AND (p_type <> 'SYSTEM_BUG_REPORT' OR coalesce(np.notify_new_bug_reports, true))
    AND (p_type <> 'SYSTEM_ABUSE_REPORT' OR coalesce(np.notify_abuse_reports, true));
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END $$;
REVOKE ALL ON FUNCTION public.notify_platform_admins(text, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notify_platform_admins(text, text, text, text, text, text) TO authenticated;
