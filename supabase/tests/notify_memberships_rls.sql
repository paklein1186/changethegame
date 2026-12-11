-- Notifications d'adhésions, rôles, invitations et candidatures (20270113150000_notify_memberships.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/notify_memberships_rls.sql
-- À lancer sur une base locale ou de préproduction. Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
-- 1 admin de la guilde, de l'organisation et hôte du pod · 2 candidate (puis admin de la guilde) · 3 membre de la guilde · 4 inconnu
-- 5 personne qui a coupé les invitations · 6 membre du pod · 7 candidat à l'organisation seulement
INSERT INTO auth.users (id, email, aud, role)
SELECT ('f9400000-0000-4000-8000-00000000000' || n)::uuid, 'm' || n || '@adhesions.test', 'authenticated', 'authenticated' FROM generate_series(1, 7) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@adhesions.test' ON CONFLICT DO NOTHING;
INSERT INTO public.guilds (id, name, created_by_user_id, enable_membership)
VALUES ('f9400000-0000-4000-8000-0000000000a1', 'Guilde de test (adhésions)', 'f9400000-0000-4000-8000-000000000001', true);
INSERT INTO public.guild_members (guild_id, user_id, role)
VALUES ('f9400000-0000-4000-8000-0000000000a1', 'f9400000-0000-4000-8000-000000000001', 'ADMIN'),
  ('f9400000-0000-4000-8000-0000000000a1', 'f9400000-0000-4000-8000-000000000003', 'MEMBER') ON CONFLICT DO NOTHING;
INSERT INTO public.companies (id, name) VALUES ('f9400000-0000-4000-8000-0000000000a2', 'Organisation de test (adhésions)');
INSERT INTO public.company_members (company_id, user_id, role)
VALUES ('f9400000-0000-4000-8000-0000000000a2', 'f9400000-0000-4000-8000-000000000001', 'admin');
INSERT INTO public.pods (id, name, creator_id) VALUES ('f9400000-0000-4000-8000-0000000000a3', 'Pod de test (adhésions)', 'f9400000-0000-4000-8000-000000000001');
INSERT INTO public.pod_members (pod_id, user_id, role)
VALUES ('f9400000-0000-4000-8000-0000000000a3', 'f9400000-0000-4000-8000-000000000001', 'HOST'),
  ('f9400000-0000-4000-8000-0000000000a3', 'f9400000-0000-4000-8000-000000000006', 'MEMBER');
INSERT INTO public.notification_preferences (user_id)
SELECT 'f9400000-0000-4000-8000-000000000005' WHERE NOT EXISTS
  (SELECT 1 FROM public.notification_preferences WHERE user_id = 'f9400000-0000-4000-8000-000000000005');
UPDATE public.notification_preferences SET notify_invitations_to_units = false WHERE user_id = 'f9400000-0000-4000-8000-000000000005';

CREATE FUNCTION pg_temp.ask(n int, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', format('{"sub":"f9400000-0000-4000-8000-00000000000%s","role":"authenticated"}', n), true);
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
-- La personne n appelle public.<appel> ; rend le nombre de notifications écrites.
CREATE FUNCTION pg_temp.call(n int, p_call text) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.ask(n, format('SELECT x->>''inserted'' FROM public.%s AS x', p_call))
$$;
CREATE FUNCTION pg_temp.id(s text) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT 'f9400000-0000-4000-8000-0000000000' || s $$;
CREATE FUNCTION pg_temp.user(n int) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT 'f9400000-0000-4000-8000-00000000000' || n $$;
-- Types reçus par la personne r de la part d'une personne (les déclencheurs écrivent sans expéditeur).
CREATE FUNCTION pg_temp.received(r int) RETURNS text LANGUAGE sql AS $$
  SELECT coalesce(string_agg(type, ',' ORDER BY type COLLATE "C"), '') FROM public.notifications
  WHERE user_id = pg_temp.user(r)::uuid AND sender_user_id IS NOT NULL
$$;

-- Droits
SELECT pg_temp.expect('un visiteur non connecté n''appelle pas notify_unit_invite',
  (SELECT CASE WHEN has_function_privilege('anon', 'public.notify_unit_invite(text,uuid,uuid)', 'EXECUTE') THEN 'oui' ELSE 'non' END), 'non');

-- Demande d'adhésion : seulement avec une candidature en attente
SELECT pg_temp.expect('sans candidature, pas de demande à annoncer',
  pg_temp.call(2, format('notify_join_request(''guild'', %L)', pg_temp.id('a1'))), '42501');
INSERT INTO public.guild_applications (id, guild_id, applicant_user_id, status)
VALUES ('f9400000-0000-4000-8000-0000000000b1', 'f9400000-0000-4000-8000-0000000000a1', 'f9400000-0000-4000-8000-000000000002', 'PENDING');
SELECT pg_temp.expect('la candidate prévient l''admin', pg_temp.call(2, format('notify_join_request(''guild'', %L)', pg_temp.id('a1'))), '1');
SELECT pg_temp.expect('l''admin reçoit la demande', pg_temp.received(1), 'UNIT_NEW_GUILD_JOIN_REQUEST');
SELECT pg_temp.expect('un simple membre ne reçoit rien', pg_temp.received(3), '');
SELECT pg_temp.expect('le texte et le lien sont écrits par la base',
  (SELECT title || ' | ' || body || ' | ' || deep_link_url FROM notifications WHERE user_id = pg_temp.user(1)::uuid AND type = 'UNIT_NEW_GUILD_JOIN_REQUEST'),
  'Nouvelle demande pour Guilde de test (adhésions) | m2 demande à rejoindre Guilde de test (adhésions) | /guilds/f9400000-0000-4000-8000-0000000000a1?tab=members');
SELECT pg_temp.expect('annoncer deux fois la même candidature ne renvoie rien',
  pg_temp.call(2, format('notify_join_request(''guild'', %L)', pg_temp.id('a1'))), '0');

-- Décision : un admin, sur une candidature décidée
SELECT pg_temp.expect('un simple membre n''annonce pas la décision',
  pg_temp.call(3, format('notify_application_decision(''guild'', %L)', pg_temp.id('b1'))), '42501');
SELECT pg_temp.expect('pas de décision à annoncer tant qu''elle attend',
  pg_temp.call(1, format('notify_application_decision(''guild'', %L)', pg_temp.id('b1'))), 'Application is not decided');
UPDATE public.guild_applications SET status = 'APPROVED' WHERE id = 'f9400000-0000-4000-8000-0000000000b1';
INSERT INTO public.guild_members (guild_id, user_id, role)
VALUES ('f9400000-0000-4000-8000-0000000000a1', 'f9400000-0000-4000-8000-000000000002', 'MEMBER') ON CONFLICT DO NOTHING;
SELECT pg_temp.expect('l''admin accepte : décision, ajout et invitation à adhérer',
  pg_temp.call(1, format('notify_application_decision(''guild'', %L)', pg_temp.id('b1'))), '3');
SELECT pg_temp.expect('la candidate reçoit les trois', pg_temp.received(2), 'APPLICATION_APPROVED,GUILD_MEMBERSHIP_INVITE,GUILD_MEMBER_ADDED');
SELECT pg_temp.expect('l''invitation à adhérer a sa clé et son texte',
  (SELECT title || ' | ' || (data->'i18n'->>'key') FROM notifications WHERE user_id = pg_temp.user(2)::uuid AND type = 'GUILD_MEMBERSHIP_INVITE'),
  'Devenez adhérent de Guilde de test (adhésions) | membershipInvite');
SELECT pg_temp.expect('une décision ne s''annonce qu''une fois',
  pg_temp.call(1, format('notify_application_decision(''guild'', %L)', pg_temp.id('b1'))), '0');

-- Invitations : par les admins seulement (décision de PA du 2026-12-11), texte de la base, une fois par semaine
SELECT pg_temp.expect('un inconnu n''invite pas dans la guilde',
  pg_temp.call(4, format('notify_unit_invite(''guild'', %L, %L)', pg_temp.id('a1'), pg_temp.user(5))), '42501');
SELECT pg_temp.expect('un simple membre n''invite pas non plus',
  pg_temp.call(3, format('notify_unit_invite(''guild'', %L, %L)', pg_temp.id('a1'), pg_temp.user(4))), '42501');
SELECT pg_temp.expect('un simple membre du pod n''y invite pas',
  pg_temp.call(6, format('notify_unit_invite(''pod'', %L, %L)', pg_temp.id('a3'), pg_temp.user(4))), '42501');
SELECT pg_temp.expect('l''admin invite l''inconnu', pg_temp.call(1, format('notify_unit_invite(''guild'', %L, %L)', pg_temp.id('a1'), pg_temp.user(4))), '1');
SELECT pg_temp.expect('l''invitation porte le nom de la guilde et de qui invite',
  (SELECT body || ' | ' || deep_link_url FROM notifications WHERE user_id = pg_temp.user(4)::uuid AND type = 'USER_INVITED_TO_UNIT'),
  'm1 vous invite dans « Guilde de test (adhésions) » | /guilds/f9400000-0000-4000-8000-0000000000a1');
SELECT pg_temp.expect('pas deux invitations dans la semaine', pg_temp.call(1, format('notify_unit_invite(''guild'', %L, %L)', pg_temp.id('a1'), pg_temp.user(4))), '0');
SELECT pg_temp.expect('qui a coupé les invitations ne reçoit rien',
  pg_temp.call(1, format('notify_unit_invite(''guild'', %L, %L)', pg_temp.id('a1'), pg_temp.user(5))), '0');
INSERT INTO public.guild_members (guild_id, user_id, role)
VALUES ('f9400000-0000-4000-8000-0000000000a1', 'f9400000-0000-4000-8000-000000000004', 'MEMBER') ON CONFLICT DO NOTHING;
SELECT pg_temp.expect('une fois ajouté, il reçoit l''ajout (l''invitation de la semaine est déjà partie)',
  pg_temp.call(1, format('notify_unit_invite(''guild'', %L, %L)', pg_temp.id('a1'), pg_temp.user(4))), '1');
SELECT pg_temp.expect('l''ajouté a reçu l''ajout', pg_temp.received(4), 'GUILD_MEMBER_ADDED,USER_INVITED_TO_UNIT');

-- Rôles : un admin, rôle lu dans la ligne d'adhésion
SELECT pg_temp.expect('un simple membre n''annonce pas un rôle',
  pg_temp.call(3, format('notify_role_changed(''guild'', %L, %L)', pg_temp.id('a1'), pg_temp.user(2))), '42501');
SELECT pg_temp.expect('pas de rôle pour qui n''est pas membre',
  pg_temp.call(1, format('notify_role_changed(''guild'', %L, %L)', pg_temp.id('a1'), pg_temp.user(6))), 'Not a member of this entity');
UPDATE public.guild_members SET role = 'ADMIN' WHERE guild_id = 'f9400000-0000-4000-8000-0000000000a1' AND user_id = 'f9400000-0000-4000-8000-000000000002';
SELECT pg_temp.expect('l''admin annonce le nouveau rôle', pg_temp.call(1, format('notify_role_changed(''guild'', %L, %L)', pg_temp.id('a1'), pg_temp.user(2))), '1');
SELECT pg_temp.expect('le rôle annoncé est celui de la base',
  (SELECT body FROM notifications WHERE user_id = pg_temp.user(2)::uuid AND type = 'GUILD_ROLE_CHANGED'),
  'Votre rôle dans Guilde de test (adhésions) est maintenant : Admin');
SELECT pg_temp.expect('le même rôle ne s''annonce pas deux fois de suite',
  pg_temp.call(1, format('notify_role_changed(''guild'', %L, %L)', pg_temp.id('a1'), pg_temp.user(2))), '0');
UPDATE public.pod_members SET role = 'HOST' WHERE pod_id = 'f9400000-0000-4000-8000-0000000000a3' AND user_id = 'f9400000-0000-4000-8000-000000000006';
SELECT pg_temp.expect('l''hôte annonce un nouvel hôte du pod', pg_temp.call(1, format('notify_role_changed(''pod'', %L, %L)', pg_temp.id('a3'), pg_temp.user(6))), '1');
SELECT pg_temp.expect('avec la clé « hôte du pod »',
  (SELECT type || ' | ' || (data->'i18n'->>'key') FROM notifications WHERE user_id = pg_temp.user(6)::uuid), 'UNIT_CO_HOST_CHANGED | podHostGranted');

-- Badges : un admin, sur une attribution récente
INSERT INTO public.entity_roles (id, entity_type, entity_id, name, code)
VALUES ('f9400000-0000-4000-8000-0000000000c1', 'guild', 'f9400000-0000-4000-8000-0000000000a1', 'Badge de test', 'badge_test_notif');
SELECT pg_temp.expect('sans attribution, pas de badge à annoncer',
  pg_temp.call(1, format('notify_role_assigned(%L, %L)', pg_temp.id('c1'), pg_temp.user(3))), '42501');
INSERT INTO public.entity_member_roles (entity_role_id, user_id)
VALUES ('f9400000-0000-4000-8000-0000000000c1', 'f9400000-0000-4000-8000-000000000003');
SELECT pg_temp.expect('un simple membre n''annonce pas un badge',
  pg_temp.call(4, format('notify_role_assigned(%L, %L)', pg_temp.id('c1'), pg_temp.user(3))), '42501');
SELECT pg_temp.expect('l''admin annonce le badge', pg_temp.call(1, format('notify_role_assigned(%L, %L)', pg_temp.id('c1'), pg_temp.user(3))), '1');
SELECT pg_temp.expect('le nom du badge vient de la base',
  (SELECT body FROM notifications WHERE user_id = pg_temp.user(3)::uuid AND type = 'GUILD_ROLE_CHANGED'), 'Vous avez reçu le rôle « Badge de test »');
SELECT pg_temp.expect('une attribution ne s''annonce qu''une fois',
  pg_temp.call(1, format('notify_role_assigned(%L, %L)', pg_temp.id('c1'), pg_temp.user(3))), '0');

-- Partenariat accepté : un admin de l'entité sollicitée, vers les admins de celle qui demandait
INSERT INTO public.partnerships (id, from_entity_type, from_entity_id, to_entity_type, to_entity_id, status, created_by_user_id)
VALUES ('f9400000-0000-4000-8000-0000000000d1', 'COMPANY', 'f9400000-0000-4000-8000-0000000000a2', 'GUILD',
  'f9400000-0000-4000-8000-0000000000a1', 'PENDING', 'f9400000-0000-4000-8000-000000000001');
SELECT pg_temp.expect('pas d''annonce tant que le partenariat attend',
  pg_temp.call(1, format('notify_partnership_accepted(%L)', pg_temp.id('d1'))), 'Partnership is not accepted');
UPDATE public.partnerships SET status = 'ACCEPTED' WHERE id = 'f9400000-0000-4000-8000-0000000000d1';
SELECT pg_temp.expect('un simple membre de la guilde n''annonce pas le partenariat',
  pg_temp.call(3, format('notify_partnership_accepted(%L)', pg_temp.id('d1'))), '42501');
SELECT pg_temp.expect('l''admin de la guilde prévient les admins de l''organisation',
  pg_temp.call(2, format('notify_partnership_accepted(%L)', pg_temp.id('d1'))), '1');
SELECT pg_temp.expect('avec le nom de la guilde partenaire',
  (SELECT body || ' | ' || deep_link_url FROM notifications WHERE user_id = pg_temp.user(1)::uuid AND type = 'UNIT_PARTNERSHIP_ACCEPTED'),
  'Votre partenariat avec Guilde de test (adhésions) est accepté | /companies/f9400000-0000-4000-8000-0000000000a2?tab=partnerships');
SELECT pg_temp.expect('un partenariat ne s''annonce qu''une fois',
  pg_temp.call(1, format('notify_partnership_accepted(%L)', pg_temp.id('d1'))), '0');

-- Nouvel abonné : un abonnement récent de l'appelant, une annonce par mois
SELECT pg_temp.expect('sans abonnement, pas d''annonce',
  pg_temp.call(4, format('notify_new_follower(%L)', pg_temp.user(7))), '42501');
INSERT INTO public.follows (follower_id, target_type, target_id)
VALUES ('f9400000-0000-4000-8000-000000000004', 'USER', 'f9400000-0000-4000-8000-000000000007');
SELECT pg_temp.expect('l''abonné prévient la personne suivie', pg_temp.call(4, format('notify_new_follower(%L)', pg_temp.user(7))), '1');
SELECT pg_temp.expect('avec son nom et son profil',
  (SELECT body || ' | ' || deep_link_url FROM notifications WHERE user_id = pg_temp.user(7)::uuid AND type = 'FOLLOWER_NEW'),
  'm4 vous suit | /users/f9400000-0000-4000-8000-000000000004');
DELETE FROM public.follows WHERE follower_id = 'f9400000-0000-4000-8000-000000000004' AND target_id = 'f9400000-0000-4000-8000-000000000007';
INSERT INTO public.follows (follower_id, target_type, target_id)
VALUES ('f9400000-0000-4000-8000-000000000004', 'USER', 'f9400000-0000-4000-8000-000000000007');
SELECT pg_temp.expect('suivre, ne plus suivre, suivre ne relance pas', pg_temp.call(4, format('notify_new_follower(%L)', pg_temp.user(7))), '0');

-- La barrière générique ne laisse plus passer ces types ni ces liens
SELECT pg_temp.expect('send_notifications refuse les nouveaux abonnés',
  pg_temp.ask(4, $q$SELECT (x->>'inserted') FROM public.send_notifications('[{"user_id":"f9400000-0000-4000-8000-000000000007","type":"FOLLOWER_NEW","title":"Faux"}]'::jsonb) AS x$q$),
  'Notification type FOLLOWER_NEW cannot be sent from the app');
SELECT pg_temp.expect('send_notifications refuse les rôles',
  pg_temp.ask(1, $q$SELECT (x->>'inserted') FROM public.send_notifications('[{"user_id":"f9400000-0000-4000-8000-000000000003","type":"GUILD_ROLE_CHANGED","title":"Faux"}]'::jsonb) AS x$q$),
  'Notification type GUILD_ROLE_CHANGED cannot be sent from the app');
INSERT INTO public.company_applications (company_id, applicant_user_id)
VALUES ('f9400000-0000-4000-8000-0000000000a2', 'f9400000-0000-4000-8000-000000000007');
SELECT pg_temp.expect('une candidature ne relie plus l''admin et la candidate pour les autres types',
  pg_temp.ask(1, $q$SELECT (x->>'inserted') || '/' || (x->>'refused') FROM public.send_notifications('[{"user_id":"f9400000-0000-4000-8000-000000000007","type":"ENTITY_NEW_DECISION","title":"Hameçon"}]'::jsonb) AS x$q$),
  '0/1');

SELECT 'Tous les contrôles des notifications d''adhésions sont passés' AS resultat;
ROLLBACK;
