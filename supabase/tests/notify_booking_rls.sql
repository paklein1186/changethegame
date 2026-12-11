-- Notifications de réservation (20270113110000_notify_booking.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/notify_booking_rls.sql
-- À lancer sur une base locale ou de préproduction. Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
-- 1 demandeur · 2 prestataire (personne) · 3 admin de la guilde prestataire · 4 inconnu · 5 simple membre de la guilde
INSERT INTO auth.users (id, email, aud, role)
SELECT ('f9200000-0000-4000-8000-00000000000' || n)::uuid, 'b' || n || '@reservations.test', 'authenticated', 'authenticated' FROM generate_series(1, 5) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@reservations.test' ON CONFLICT DO NOTHING;
UPDATE public.profiles SET name = 'Alice' WHERE user_id = 'f9200000-0000-4000-8000-000000000001';
INSERT INTO public.guilds (id, name, created_by_user_id)
VALUES ('f9200000-0000-4000-8000-0000000000a1', 'Guilde de test (réservations)', 'f9200000-0000-4000-8000-000000000003');
INSERT INTO public.guild_members (guild_id, user_id, role)
VALUES ('f9200000-0000-4000-8000-0000000000a1', 'f9200000-0000-4000-8000-000000000003', 'ADMIN'),
  ('f9200000-0000-4000-8000-0000000000a1', 'f9200000-0000-4000-8000-000000000005', 'MEMBER') ON CONFLICT DO NOTHING;
-- Un service de la personne 2 (payant), un service de la guilde (gratuit).
INSERT INTO public.services (id, title, owner_type, owner_id, provider_user_id, price_amount)
VALUES ('f9200000-0000-4000-8000-0000000000b1', 'Atelier', 'USER', 'f9200000-0000-4000-8000-000000000002', 'f9200000-0000-4000-8000-000000000002', 25);
INSERT INTO public.services (id, title, owner_type, owner_id, provider_guild_id, price_amount)
VALUES ('f9200000-0000-4000-8000-0000000000b2', 'Permanence', 'GUILD', 'f9200000-0000-4000-8000-0000000000a1', 'f9200000-0000-4000-8000-0000000000a1', 0);
INSERT INTO public.bookings (id, service_id, requester_id, provider_user_id, status, amount, currency, start_date_time, end_date_time)
VALUES ('f9200000-0000-4000-8000-0000000000c1', 'f9200000-0000-4000-8000-0000000000b1', 'f9200000-0000-4000-8000-000000000001',
        'f9200000-0000-4000-8000-000000000002', 'PENDING', 25, 'EUR', '2027-01-20 09:00+00', '2027-01-20 10:00+00');
INSERT INTO public.bookings (id, service_id, requester_id, provider_guild_id, status, amount)
VALUES ('f9200000-0000-4000-8000-0000000000c2', 'f9200000-0000-4000-8000-0000000000b2', 'f9200000-0000-4000-8000-000000000001',
        'f9200000-0000-4000-8000-0000000000a1', 'CONFIRMED', 0);

CREATE FUNCTION pg_temp.ask(n int, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', format('{"sub":"f9200000-0000-4000-8000-00000000000%s","role":"authenticated"}', n), true);
  SET LOCAL ROLE authenticated;
  BEGIN
    EXECUTE q INTO v_out;
  EXCEPTION WHEN OTHERS THEN v_out := CASE WHEN SQLSTATE = '22023' THEN SQLERRM ELSE SQLSTATE END;
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  RETURN v_out;
END $$;
CREATE FUNCTION pg_temp.expect(p_label text, p_got text, p_want text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_got IS DISTINCT FROM p_want THEN RAISE EXCEPTION 'ÉCHEC : % (attendu %, obtenu %)', p_label, p_want, p_got; END IF;
  RAISE NOTICE 'OK : %', p_label;
END $$;
-- La personne n annonce l'action sur la réservation c1 ou c2 ; rend le nombre de notifications écrites.
CREATE FUNCTION pg_temp.notify(n int, p_booking text, p_action text) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.ask(n, format($q$SELECT x->>'inserted' FROM public.notify_booking('f9200000-0000-4000-8000-0000000000%s'::uuid, %L) AS x$q$,
    p_booking, p_action))
$$;
-- Notifications reçues par la personne r pour la réservation (par type : created_at est le même dans la transaction).
CREATE FUNCTION pg_temp.received(r int, p_booking text) RETURNS text LANGUAGE sql AS $$
  SELECT coalesce(string_agg(type || ':' || (data->>'action'), ',' ORDER BY type), '') FROM public.notifications
  WHERE user_id = ('f9200000-0000-4000-8000-00000000000' || r)::uuid AND related_entity_id = 'f9200000-0000-4000-8000-0000000000' || p_booking
$$;

-- Droits sur la fonction
SELECT pg_temp.expect('un visiteur non connecté n''appelle pas notify_booking',
  (SELECT CASE WHEN has_function_privilege('anon', 'public.notify_booking(uuid,text)', 'EXECUTE') THEN 'oui' ELSE 'non' END), 'non');
SELECT pg_temp.expect('une action inconnue est refusée', pg_temp.notify(1, 'c1', 'paid'), 'Unknown booking action paid');

-- Nouvelle demande : seul le demandeur l'annonce
SELECT pg_temp.expect('un inconnu n''annonce pas une demande', pg_temp.notify(4, 'c1', 'requested'), '42501');
SELECT pg_temp.expect('le prestataire n''annonce pas une demande à sa place', pg_temp.notify(2, 'c1', 'requested'), '42501');
SELECT pg_temp.expect('le demandeur annonce sa demande : prestataire + son récapitulatif', pg_temp.notify(1, 'c1', 'requested'), '2');
SELECT pg_temp.expect('le prestataire reçoit la demande', pg_temp.received(2, 'c1'), 'BOOKING_REQUESTED:requested');
SELECT pg_temp.expect('le demandeur reçoit « demande envoyée » (réservation pas encore confirmée)', pg_temp.received(1, 'c1'), 'BOOKING_UPDATED:sent');
SELECT pg_temp.expect('le texte est écrit par la base, avec heure et prix',
  (SELECT title || ' | ' || body FROM notifications WHERE user_id = 'f9200000-0000-4000-8000-000000000002' AND type = 'BOOKING_REQUESTED'),
  E'New booking request | Alice requested "Atelier"\n📅 20/01/2027 10:00 – 11:00\n🟩 625 Coins (≈ €25)');
SELECT pg_temp.expect('l''expéditeur et le lien sont enregistrés',
  (SELECT sender_user_id::text || ' ' || deep_link_url FROM notifications WHERE user_id = 'f9200000-0000-4000-8000-000000000002' AND type = 'BOOKING_REQUESTED'),
  'f9200000-0000-4000-8000-000000000001 /bookings/f9200000-0000-4000-8000-0000000000c1');
SELECT pg_temp.expect('annoncer deux fois la même demande ne renvoie rien', pg_temp.notify(1, 'c1', 'requested'), '0');

-- Réponse du prestataire : l'action doit correspondre au statut
SELECT pg_temp.expect('le demandeur n''accepte pas lui-même', pg_temp.notify(1, 'c1', 'accepted'), '42501');
SELECT pg_temp.expect('« acceptée » est refusé tant que la réservation est en attente',
  pg_temp.notify(2, 'c1', 'accepted'), 'Booking status PENDING does not match action accepted');
UPDATE public.bookings SET status = 'ACCEPTED' WHERE id = 'f9200000-0000-4000-8000-0000000000c1';
SELECT pg_temp.expect('le prestataire annonce l''acceptation au demandeur', pg_temp.notify(2, 'c1', 'accepted'), '1');
SELECT pg_temp.expect('le demandeur la reçoit', pg_temp.received(1, 'c1'), 'BOOKING_CONFIRMED:accepted,BOOKING_UPDATED:sent');
SELECT pg_temp.expect('elle porte de quoi construire le courriel de confirmation',
  (SELECT data->>'serviceTitle' || ' ' || (data->>'amount') FROM notifications WHERE user_id = 'f9200000-0000-4000-8000-000000000001' AND type = 'BOOKING_CONFIRMED'),
  'Atelier 25');

-- Annulation par le demandeur : le côté prestataire est prévenu
UPDATE public.bookings SET status = 'CANCELLED' WHERE id = 'f9200000-0000-4000-8000-0000000000c1';
SELECT pg_temp.expect('un inconnu n''annonce pas l''annulation', pg_temp.notify(4, 'c1', 'cancelled'), '42501');
SELECT pg_temp.expect('le demandeur annonce son annulation au prestataire', pg_temp.notify(1, 'c1', 'cancelled'), '1');
SELECT pg_temp.expect('le prestataire la reçoit', pg_temp.received(2, 'c1'), 'BOOKING_CANCELLED:cancelled,BOOKING_REQUESTED:requested');

-- Service d'une guilde : ses admins sont le côté prestataire, pas ses simples membres
SELECT pg_temp.expect('demande sur un service de guilde : admin + récapitulatif', pg_temp.notify(1, 'c2', 'requested'), '2');
SELECT pg_temp.expect('l''admin de la guilde reçoit la demande', pg_temp.received(3, 'c2'), 'BOOKING_REQUESTED:requested');
SELECT pg_temp.expect('un simple membre ne reçoit rien', pg_temp.received(5, 'c2'), '');
SELECT pg_temp.expect('le demandeur reçoit « confirmée » (réservation gratuite confirmée)', pg_temp.received(1, 'c2'), 'BOOKING_CONFIRMED:confirmed');
UPDATE public.bookings SET status = 'CANCELLED' WHERE id = 'f9200000-0000-4000-8000-0000000000c2';
SELECT pg_temp.expect('un simple membre n''annule pas au nom de la guilde', pg_temp.notify(5, 'c2', 'cancelled'), '42501');
SELECT pg_temp.expect('l''admin de la guilde annonce l''annulation au demandeur', pg_temp.notify(3, 'c2', 'cancelled'), '1');
SELECT pg_temp.expect('le demandeur la reçoit', pg_temp.received(1, 'c2'), 'BOOKING_CANCELLED:cancelled,BOOKING_CONFIRMED:confirmed');

-- La barrière générique ne laisse plus passer les réservations
SELECT pg_temp.expect('send_notifications refuse les types de réservation',
  pg_temp.ask(1, $q$SELECT (x->>'inserted') FROM public.send_notifications('[{"user_id":"f9200000-0000-4000-8000-000000000002","type":"BOOKING_REQUESTED","title":"Faux"}]'::jsonb) AS x$q$),
  'Notification type BOOKING_REQUESTED cannot be sent from the app');
SELECT pg_temp.expect('une réservation ne relie plus deux personnes pour les autres types',
  pg_temp.ask(1, $q$SELECT (x->>'inserted') || '/' || (x->>'refused') FROM public.send_notifications('[{"user_id":"f9200000-0000-4000-8000-000000000002","type":"ENTITY_NEW_DECISION","title":"Hameçon"}]'::jsonb) AS x$q$),
  '0/1');

SELECT 'Tous les contrôles des notifications de réservation sont passés' AS resultat;
ROLLBACK;
