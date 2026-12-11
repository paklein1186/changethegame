-- Aucun compte n'écrit de notification directement (20270113100000_notifications_send_barrier.sql,
-- 20270113120000_notifications_close_remaining_insert.sql, fermée par 20270113190000_notify_broadcasts.sql) :
-- ni politique d'insertion, ni fonction générique. Chaque thème a sa preuve exacte (supabase/tests/notify_*_rls.sql).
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
-- La porte
SELECT pg_temp.expect('aucune politique d''insertion sur notifications, quel que soit son nom',
  (SELECT count(*)::text FROM pg_policies WHERE schemaname = 'public' AND tablename = 'notifications' AND cmd IN ('INSERT', 'ALL')), '0');
SELECT pg_temp.expect('plus d''insertion directe par un compte connecté',
  pg_temp.ask(3, $q$INSERT INTO notifications (user_id, type, title) VALUES ('f9100000-0000-4000-8000-000000000002', 'ENTITY_NEW_DECISION', 'Hameçon') RETURNING id::text$q$), '42501');
SELECT pg_temp.expect('l''admin de la guilde non plus',
  pg_temp.ask(1, $q$INSERT INTO notifications (user_id, type, title) VALUES ('f9100000-0000-4000-8000-000000000002', 'ENTITY_NEW_DECISION', 'Hameçon') RETURNING id::text$q$), '42501');

-- Plus de fonction générique : send_notifications n'est plus exécutable, pour aucun type
SELECT pg_temp.expect('un compte connecté n''appelle plus send_notifications',
  (SELECT CASE WHEN has_function_privilege('authenticated', 'public.send_notifications(jsonb)', 'EXECUTE') THEN 'oui' ELSE 'non' END), 'non');
SELECT pg_temp.expect('un visiteur non plus',
  (SELECT CASE WHEN has_function_privilege('anon', 'public.send_notifications(jsonb)', 'EXECUTE') THEN 'oui' ELSE 'non' END), 'non');
SELECT pg_temp.expect('l''appel est refusé, même vers un abonné',
  pg_temp.ask(1, $q$SELECT (x->>'inserted') FROM public.send_notifications('[{"user_id":"f9100000-0000-4000-8000-000000000004","type":"FOLLOWED_USER_NEW_POST","title":"Bonjour"}]'::jsonb) AS x$q$), '42501');
SELECT pg_temp.expect('ni à soi-même',
  pg_temp.ask(3, $q$SELECT (x->>'inserted') FROM public.send_notifications('[{"user_id":"f9100000-0000-4000-8000-000000000003","type":"QUEST_UPDATE","title":"Bonjour"}]'::jsonb) AS x$q$), '42501');
SELECT pg_temp.expect('aucun type n''est plus envoyable depuis les écrans',
  (SELECT coalesce(array_length(public.notification_client_types(), 1), 0)::text), '0');
SELECT pg_temp.expect('les écritures internes ne sont pas appelables directement',
  (SELECT string_agg(f, ',' ORDER BY f) FROM unnest(ARRAY[
     'notification_link_ok(uuid,uuid,text,text,text)',
     'notification_write(uuid,uuid,text,text,jsonb,text,text,text,jsonb)',
     'notification_broadcast(uuid,uuid[],text,text,jsonb,text,text,text,jsonb)']) f
   WHERE has_function_privilege('authenticated', 'public.' || f, 'EXECUTE')), NULL);

-- Les signalements passent par notify_platform_admins, qui choisit seul les destinataires
SELECT pg_temp.expect('un signalement va aux admins de la plateforme',
  pg_temp.ask(3, $q$SELECT (public.notify_platform_admins('SYSTEM_ABUSE_REPORT', 'Contenu signalé', NULL, '/admin/content/reports') >= 1)::text$q$), 'true');
SELECT pg_temp.expect('l''admin de la plateforme le reçoit, avec son expéditeur',
  (SELECT user_id::text || '/' || sender_user_id::text FROM notifications WHERE type = 'SYSTEM_ABUSE_REPORT' AND user_id = 'f9100000-0000-4000-8000-000000000005'),
  'f9100000-0000-4000-8000-000000000005/f9100000-0000-4000-8000-000000000003');
SELECT pg_temp.expect('pas d''autre type par ce chemin',
  pg_temp.ask(3, $q$SELECT public.notify_platform_admins('ENTITY_NEW_DECISION', 'Hameçon')::text$q$), 'invalid_type');

SELECT 'Tous les contrôles des notifications sont passés' AS resultat;
ROLLBACK;
