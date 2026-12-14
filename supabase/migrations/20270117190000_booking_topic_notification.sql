-- La demande de réservation dit sur quel sujet (PA, 2026-12-14) : quand le demandeur a choisi une compétence de la
-- personne (bookings.topic_capability_id), la notification de demande et le récapitulatif la nomment, et data.topic
-- la porte pour l'affichage. Le reste de notify_booking est inchangé (20270113110000).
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
  v_topic text;
  v_about text := '';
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
  -- Le sujet choisi parmi les compétences de la personne (formats découverte et accompagnement, PA 2026-12-14) :
  -- la personne sait de quoi on veut lui parler avant d'accepter.
  IF b.topic_capability_id IS NOT NULL THEN
    SELECT nullif(btrim(c.label), '') INTO v_topic FROM capabilities c WHERE c.id = b.topic_capability_id;
    IF v_topic IS NOT NULL THEN v_about := E'\n💬 ' || v_topic; END IF;
  END IF;
  v_data := jsonb_build_object('bookingId', b.id, 'serviceTitle', s.title, 'topic', v_topic,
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
      WHEN 'requested' THEN v_name || ' requested "' || v_title || '"' || v_about || v_when || v_price
      WHEN 'confirmed' THEN 'Your session for "' || v_title || '" is confirmed' || v_when
      WHEN 'sent' THEN 'Your booking request for "' || v_title || '" was sent' || v_about || v_when || v_price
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

NOTIFY pgrst, 'reload schema';
