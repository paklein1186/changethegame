-- Notifications envoyées par les écrans (20270113100000_notifications_send_barrier.sql, 20270113120000_notifications_close_remaining_insert.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/notifications_send_rls.sql
-- À lancer sur une base locale ou de préproduction. Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
-- 1 admin de la guilde · 2 membre · 3 inconnu · 4 abonné de 1 · 5 admin de la plateforme
INSERT INTO auth.users (id, email, aud, role)
SELECT ('f9100000-0000-4000-8000-00000000000' || n)::uuid, 'p' || n || '@notifs.test', 'authenticated', 'authenticated' FROM generate_series(1, 5) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@notifs.test' ON CONFLICT DO NOTHING;
INSERT INTO public.guilds (id, name, created_by_user_id)
VALUES ('f9100000-0000-4000-8000-0000000000a1', 'Guilde de test (notifications)', 'f9100000-0000-4000-8000-000000000001');
INSERT INTO public.guild_members (guild_id, user_id, role)
VALUES ('f9100000-0000-4000-8000-0000000000a1', 'f9100000-0000-4000-8000-000000000001', 'ADMIN'),
  ('f9100000-0000-4000-8000-0000000000a1', 'f9100000-0000-4000-8000-000000000002', 'MEMBER') ON CONFLICT DO NOTHING;
INSERT INTO public.follows (follower_id, target_type, target_id)
VALUES ('f9100000-0000-4000-8000-000000000004', 'USER', 'f9100000-0000-4000-8000-000000000001');
INSERT INTO public.user_roles (user_id, role) VALUES ('f9100000-0000-4000-8000-000000000005', 'admin');

CREATE FUNCTION pg_temp.ask(n int, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', format('{"sub":"f9100000-0000-4000-8000-00000000000%s","role":"authenticated"}', n), true);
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
-- Envoie une notification de n vers le destinataire r ; rend « insérées/refusées ».
CREATE FUNCTION pg_temp.send(n int, r int, p_type text, p_extra text DEFAULT '') RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.ask(n, format($q$SELECT (x->>'inserted') || '/' || (x->>'refused')
    FROM public.send_notifications('[{"user_id":"f9100000-0000-4000-8000-00000000000%s","type":"%s","title":"Bonjour"%s}]'::jsonb) AS x$q$,
    r, p_type, p_extra))
$$;

-- La porte
SELECT pg_temp.expect('aucune politique d''insertion sur notifications, quel que soit son nom',
  (SELECT count(*)::text FROM pg_policies WHERE schemaname = 'public' AND tablename = 'notifications' AND cmd IN ('INSERT', 'ALL')), '0');
SELECT pg_temp.expect('plus d''insertion directe par un compte connecté',
  pg_temp.ask(3, $q$INSERT INTO notifications (user_id, type, title) VALUES ('f9100000-0000-4000-8000-000000000002', 'GUILD_ROLE_CHANGED', 'Hameçon') RETURNING id::text$q$), '42501');
SELECT pg_temp.expect('un visiteur non connecté n''appelle pas la fonction',
  (SELECT CASE WHEN has_function_privilege('anon', 'public.send_notifications(jsonb)', 'EXECUTE') THEN 'oui' ELSE 'non' END), 'non');
SELECT pg_temp.expect('les règles de lien ne sont pas appelables directement',
  (SELECT CASE WHEN has_function_privilege('authenticated', 'public.notification_link_ok(uuid,uuid,text,text,text)', 'EXECUTE') THEN 'oui' ELSE 'non' END), 'non');

-- Formes refusées
SELECT pg_temp.expect('un lien extérieur est refusé',
  pg_temp.send(1, 2, 'GUILD_ROLE_CHANGED', ',"deep_link_url":"https://evil.example"'), 'Links must be internal paths');
SELECT pg_temp.expect('un lien « //hôte » est refusé',
  pg_temp.send(1, 2, 'GUILD_ROLE_CHANGED', ',"deep_link_url":"//evil.example/x"'), 'Links must be internal paths');
SELECT pg_temp.expect('un type réservé au serveur est refusé',
  pg_temp.send(1, 2, 'CREDIT_RECEIVED'), 'Notification type CREDIT_RECEIVED cannot be sent from the app');

-- Lien entre l'expéditeur et le destinataire
SELECT pg_temp.expect('un inconnu ne prévient pas un membre de la guilde',
  pg_temp.send(3, 2, 'GUILD_ROLE_CHANGED', ',"deep_link_url":"/guilds/f9100000-0000-4000-8000-0000000000a1"'), '0/1');
SELECT pg_temp.expect('l''admin prévient un membre de sa guilde',
  pg_temp.send(1, 2, 'GUILD_ROLE_CHANGED', ',"related_entity_type":"GUILD","related_entity_id":"f9100000-0000-4000-8000-0000000000a1"'), '1/0');
SELECT pg_temp.expect('l''expéditeur est enregistré',
  (SELECT sender_user_id::text FROM notifications WHERE user_id = 'f9100000-0000-4000-8000-000000000002' AND type = 'GUILD_ROLE_CHANGED'),
  'f9100000-0000-4000-8000-000000000001');
SELECT pg_temp.expect('un doublon de moins d''une minute est ignoré',
  pg_temp.send(1, 2, 'GUILD_ROLE_CHANGED', ',"related_entity_type":"GUILD","related_entity_id":"f9100000-0000-4000-8000-0000000000a1"'), '0/0');
SELECT pg_temp.expect('un abonné reçoit les nouveautés de la personne suivie',
  pg_temp.send(1, 4, 'FOLLOWED_USER_NEW_POST'), '1/0');
SELECT pg_temp.expect('mais la personne suivie ne reçoit rien de son abonné à ce titre',
  pg_temp.send(4, 1, 'FOLLOWED_USER_NEW_POST'), '0/1');
SELECT pg_temp.expect('chacun peut se prévenir soi-même',
  pg_temp.send(3, 3, 'milestone_completed'), '1/0');

-- Invitations : seul un membre de l'entité y invite
SELECT pg_temp.expect('un inconnu n''invite personne dans la guilde',
  pg_temp.send(3, 4, 'USER_INVITED_TO_UNIT', ',"related_entity_type":"GUILD","related_entity_id":"f9100000-0000-4000-8000-0000000000a1"'), '0/1');
SELECT pg_temp.expect('un membre y invite quelqu''un',
  pg_temp.send(2, 3, 'USER_INVITED_TO_UNIT', ',"related_entity_type":"GUILD","related_entity_id":"f9100000-0000-4000-8000-0000000000a1"'), '1/0');

-- Admins de l'entité concernée, candidatures
SELECT pg_temp.expect('une demande d''adhésion va aux admins de la guilde',
  pg_temp.send(3, 1, 'UNIT_NEW_GUILD_JOIN_REQUEST', ',"related_entity_type":"GUILD","related_entity_id":"f9100000-0000-4000-8000-0000000000a1"'), '1/0');
SELECT pg_temp.expect('mais pas à ses simples membres',
  pg_temp.send(3, 2, 'UNIT_NEW_GUILD_JOIN_REQUEST', ',"related_entity_type":"GUILD","related_entity_id":"f9100000-0000-4000-8000-0000000000a1"'), '0/1');
SELECT pg_temp.expect('sans candidature, l''admin ne répond pas à un inconnu',
  pg_temp.send(1, 3, 'APPLICATION_REJECTED'), '0/1');
INSERT INTO public.guild_applications (guild_id, applicant_user_id)
VALUES ('f9100000-0000-4000-8000-0000000000a1', 'f9100000-0000-4000-8000-000000000003');
SELECT pg_temp.expect('avec sa candidature, l''admin lui répond',
  pg_temp.send(1, 3, 'APPLICATION_REJECTED'), '1/0');

-- Signalements : seulement vers les admins de la plateforme
SELECT pg_temp.expect('un signalement va aux admins de la plateforme',
  pg_temp.send(3, 5, 'SYSTEM_ABUSE_REPORT', ',"deep_link_url":"/admin/content/reports"'), '1/0');
SELECT pg_temp.expect('un « signalement » vers quelqu''un d''autre est refusé',
  pg_temp.send(1, 2, 'SYSTEM_ABUSE_REPORT'), '0/1');

-- Plafond par destinataire
SELECT pg_temp.expect('au-delà de 30 par heure vers la même personne, l''envoi est refusé',
  ((SELECT string_agg(pg_temp.send(1, 2, 'GUILD_ROLE_CHANGED', format(',"related_entity_id":"tour-%s"', g)), ',' ORDER BY g)
    FROM generate_series(1, 31) g) LIKE '%,0/1')::text, 'true');

SELECT 'Tous les contrôles des notifications sont passés' AS resultat;
ROLLBACK;
