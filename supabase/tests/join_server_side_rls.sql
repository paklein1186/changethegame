-- Rejoindre une guilde, une organisation ou un pod (20270119150000_join_server_side.sql) : la base décide.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/join_server_side_rls.sql
-- À lancer sur une base locale ou de préproduction. Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
SELECT set_config('request.jwt.claims', '{"sub":"f1000000-0000-4000-8000-000000000001"}', true);
-- 1 admin (créateur) des guildes · 2, 5, 6 autres personnes · 3 créateur et hôte des pods · 4 admin et contact de l'organisation
INSERT INTO auth.users (id, email, aud, role)
SELECT ('f1000000-0000-4000-8000-00000000000' || n)::uuid, 'p' || n || '@rejoindre-serveur.test', 'authenticated', 'authenticated' FROM generate_series(1, 6) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@rejoindre-serveur.test' ON CONFLICT DO NOTHING;
-- a1 ouverte · a2 sur candidature · a3 sur invitation · a4 ouverte mais supprimée · a5 ouverte, à cotisation, candidature avant paiement
INSERT INTO public.guilds (id, name, created_by_user_id, join_policy, is_deleted, euro_membership_enabled, requires_application_before_payment) VALUES
  ('f1000000-0000-4000-8000-0000000000a1', 'Guilde ouverte (rejoindre serveur)', 'f1000000-0000-4000-8000-000000000001', 'OPEN', false, false, false),
  ('f1000000-0000-4000-8000-0000000000a2', 'Guilde sur candidature (rejoindre serveur)', 'f1000000-0000-4000-8000-000000000001', 'APPROVAL_REQUIRED', false, false, false),
  ('f1000000-0000-4000-8000-0000000000a3', 'Guilde sur invitation (rejoindre serveur)', 'f1000000-0000-4000-8000-000000000001', 'INVITE_ONLY', false, false, false),
  ('f1000000-0000-4000-8000-0000000000a4', 'Guilde supprimée (rejoindre serveur)', 'f1000000-0000-4000-8000-000000000001', 'OPEN', true, false, false),
  ('f1000000-0000-4000-8000-0000000000a5', 'Guilde à cotisation (rejoindre serveur)', 'f1000000-0000-4000-8000-000000000001', 'OPEN', false, true, true);
INSERT INTO public.guild_members (guild_id, user_id, role)
SELECT id, 'f1000000-0000-4000-8000-000000000001', 'ADMIN' FROM public.guilds WHERE name LIKE '%(rejoindre serveur)' ON CONFLICT DO NOTHING;
INSERT INTO public.pods (id, name, creator_id, join_policy) VALUES
  ('f1000000-0000-4000-8000-0000000000b1', 'Pod ouvert (rejoindre serveur)', 'f1000000-0000-4000-8000-000000000003', 'OPEN'),
  ('f1000000-0000-4000-8000-0000000000b2', 'Pod sur invitation (rejoindre serveur)', 'f1000000-0000-4000-8000-000000000003', 'INVITE_ONLY');
INSERT INTO public.pod_members (pod_id, user_id, role) VALUES
  ('f1000000-0000-4000-8000-0000000000b1', 'f1000000-0000-4000-8000-000000000003', 'HOST'),
  ('f1000000-0000-4000-8000-0000000000b2', 'f1000000-0000-4000-8000-000000000003', 'HOST');
INSERT INTO public.companies (id, name, contact_user_id, org_type)
VALUES ('f1000000-0000-4000-8000-0000000000c1', 'Organisation (rejoindre serveur)', 'f1000000-0000-4000-8000-000000000004', 'other');
INSERT INTO public.company_members (company_id, user_id, role)
VALUES ('f1000000-0000-4000-8000-0000000000c1', 'f1000000-0000-4000-8000-000000000004', 'ADMIN');

-- Résultat d'une requête d'une seule valeur, lancée par la personne n. En cas de refus : le code stable de la
-- fonction (invite_required, not_admin…) quand il y en a un, sinon le SQLSTATE (42501 pour une règle d'accès).
CREATE FUNCTION pg_temp.ask(n int, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', format('{"sub":"f1000000-0000-4000-8000-00000000000%s","role":"authenticated"}', n), true);
  SET LOCAL ROLE authenticated;
  BEGIN
    EXECUTE q INTO v_out;
  EXCEPTION WHEN OTHERS THEN v_out := CASE WHEN SQLERRM ~ '^[a-z_]+$' THEN SQLERRM ELSE SQLSTATE END;
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '{"sub":"f1000000-0000-4000-8000-000000000001"}', true);
  RETURN v_out;
END $$;
CREATE FUNCTION pg_temp.expect(p_label text, p_got text, p_want text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_got IS DISTINCT FROM p_want THEN RAISE EXCEPTION 'ÉCHEC : % (attendu %, obtenu %)', p_label, p_want, p_got; END IF;
  RAISE NOTICE 'OK : %', p_label;
END $$;

DO $$
DECLARE
  p text := 'f1000000-0000-4000-8000-00000000000';
  a1 text := '''f1000000-0000-4000-8000-0000000000a1'''; a2 text := '''f1000000-0000-4000-8000-0000000000a2''';
  a3 text := '''f1000000-0000-4000-8000-0000000000a3'''; a4 text := '''f1000000-0000-4000-8000-0000000000a4''';
  a5 text := '''f1000000-0000-4000-8000-0000000000a5''';
  b1 text := '''f1000000-0000-4000-8000-0000000000b1'''; b2 text := '''f1000000-0000-4000-8000-0000000000b2''';
  c1 text := '''f1000000-0000-4000-8000-0000000000c1''';
  v_token text; v_app text;
BEGIN
  -- Plus d'inscription directe de soi-même
  PERFORM pg_temp.expect('s''inscrire soi-même dans une guilde ouverte, sans la fonction',
    pg_temp.ask(2, 'INSERT INTO guild_members (guild_id, user_id, role) VALUES (' || a1 || ', ''' || p || '2'', ''MEMBER'') RETURNING ''inscrit'''), '42501');
  PERFORM pg_temp.expect('s''inscrire soi-même dans une guilde sur invitation, sans la fonction',
    pg_temp.ask(2, 'INSERT INTO guild_members (guild_id, user_id, role) VALUES (' || a3 || ', ''' || p || '2'', ''MEMBER'') RETURNING ''inscrit'''), '42501');
  PERFORM pg_temp.expect('s''inscrire soi-même dans une organisation, sans la fonction',
    pg_temp.ask(2, 'INSERT INTO company_members (company_id, user_id) VALUES (' || c1 || ', ''' || p || '2'') RETURNING ''inscrit'''), '42501');
  PERFORM pg_temp.expect('s''inscrire soi-même dans un pod, sans la fonction',
    pg_temp.ask(2, 'INSERT INTO pod_members (pod_id, user_id, role) VALUES (' || b1 || ', ''' || p || '2'', ''MEMBER'') RETURNING ''inscrit'''), '42501');
  PERFORM pg_temp.expect('s''inscrire HOST dans un pod',
    pg_temp.ask(2, 'INSERT INTO pod_members (pod_id, user_id, role) VALUES (' || b1 || ', ''' || p || '2'', ''HOST'') RETURNING ''inscrit'''), '42501');

  -- Candidatures : plus d'écriture directe
  PERFORM pg_temp.expect('créer sa candidature directement en APPROVED',
    pg_temp.ask(5, 'INSERT INTO guild_applications (guild_id, applicant_user_id, status) VALUES (' || a2 || ', ''' || p || '5'', ''APPROVED'') RETURNING ''créée'''), '42501');
  PERFORM pg_temp.expect('ni même en PENDING : la fonction seule',
    pg_temp.ask(5, 'INSERT INTO pod_applications (pod_id, applicant_user_id, status) VALUES (' || b1 || ', ''' || p || '5'', ''PENDING'') RETURNING ''créée'''), '42501');
  PERFORM pg_temp.expect('ni dans une organisation',
    pg_temp.ask(5, 'INSERT INTO company_applications (company_id, applicant_user_id, status) VALUES (' || c1 || ', ''' || p || '5'', ''APPROVED'') RETURNING ''créée'''), '42501');

  -- OPEN
  PERFORM pg_temp.expect('guilde ouverte : membre', pg_temp.ask(2, 'SELECT join_entity(''guild'', ' || a1 || ') ->> ''status'''), 'member');
  PERFORM pg_temp.expect('en MEMBER', (SELECT role::text FROM guild_members WHERE guild_id = 'f1000000-0000-4000-8000-0000000000a1' AND user_id = (p || '2')::uuid), 'MEMBER');
  PERFORM pg_temp.expect('une seconde fois : déjà membre', pg_temp.ask(2, 'SELECT join_entity(''guild'', ' || a1 || ') ->> ''status'''), 'already_member');
  PERFORM pg_temp.expect('l''admin qui « rejoint » reste admin', pg_temp.ask(1, 'SELECT join_entity(''guild'', ' || a1 || ') ->> ''status''') || ':'
    || (SELECT role::text FROM guild_members WHERE guild_id = 'f1000000-0000-4000-8000-0000000000a1' AND user_id = (p || '1')::uuid), 'already_member:ADMIN');
  PERFORM pg_temp.expect('pod ouvert : membre, jamais hôte', pg_temp.ask(2, 'SELECT join_entity(''pod'', ' || b1 || ') ->> ''status''') || ':'
    || (SELECT role::text FROM pod_members WHERE pod_id = 'f1000000-0000-4000-8000-0000000000b1' AND user_id = (p || '2')::uuid), 'member:MEMBER');
  PERFORM pg_temp.expect('sans connexion, pas de fonction', has_function_privilege('anon', 'join_entity(text, uuid, jsonb, text)', 'EXECUTE')::text, 'false');

  -- APPROVAL_REQUIRED
  PERFORM pg_temp.expect('guilde sur candidature : candidature envoyée',
    pg_temp.ask(2, 'SELECT join_entity(''guild'', ' || a2 || ', ''[{"question":"Pourquoi ?","answer":"Pour aider"}]'') ->> ''status'''), 'applied');
  PERFORM pg_temp.expect('pas encore membre', (SELECT count(*)::text FROM guild_members WHERE guild_id = 'f1000000-0000-4000-8000-0000000000a2' AND user_id = (p || '2')::uuid), '0');
  PERFORM pg_temp.expect('candidature PENDING, réponses gardées',
    (SELECT status::text || ':' || (answers -> 0 ->> 'answer') FROM guild_applications WHERE guild_id = 'f1000000-0000-4000-8000-0000000000a2' AND applicant_user_id = (p || '2')::uuid), 'PENDING:Pour aider');
  PERFORM pg_temp.expect('les admins sont prévenus', (SELECT count(*)::text FROM notifications WHERE user_id = (p || '1')::uuid AND type = 'UNIT_NEW_GUILD_JOIN_REQUEST'
    AND related_entity_id = 'f1000000-0000-4000-8000-0000000000a2'), '1');
  PERFORM pg_temp.expect('une seconde fois : déjà en attente, pas de doublon', pg_temp.ask(2, 'SELECT join_entity(''guild'', ' || a2 || ') ->> ''status''') || ':'
    || (SELECT count(*) FROM guild_applications WHERE guild_id = 'f1000000-0000-4000-8000-0000000000a2' AND applicant_user_id = (p || '2')::uuid), 'pending:1');
  PERFORM pg_temp.expect('organisation : toujours une candidature', pg_temp.ask(5, 'SELECT join_entity(''company'', ' || c1 || ') ->> ''status'''), 'applied');
  PERFORM pg_temp.expect('guilde à cotisation qui exige une candidature avant paiement : candidature même ouverte',
    pg_temp.ask(5, 'SELECT join_entity(''guild'', ' || a5 || ') ->> ''status'''), 'applied');
  PERFORM pg_temp.expect('réponses démesurées refusées',
    pg_temp.ask(6, 'SELECT join_entity(''guild'', ' || a2 || ', to_jsonb(array_fill(''x''::text, ARRAY[40]))) ->> ''status'''), 'answers_invalid');

  -- Décider
  v_app := (SELECT id::text FROM guild_applications WHERE guild_id = 'f1000000-0000-4000-8000-0000000000a2' AND applicant_user_id = (p || '2')::uuid);
  PERFORM pg_temp.expect('une autre personne ne décide pas', pg_temp.ask(5, 'SELECT decide_join_application(''guild'', ''' || v_app || ''', true)'), 'not_admin');
  PERFORM pg_temp.expect('la candidate non plus', pg_temp.ask(2, 'SELECT decide_join_application(''guild'', ''' || v_app || ''', true)'), 'not_admin');
  PERFORM pg_temp.expect('ni par la table', pg_temp.ask(2, 'UPDATE guild_applications SET status = ''APPROVED'' WHERE id = ''' || v_app || ''' RETURNING ''modifiée'''), '42501');
  PERFORM pg_temp.expect('l''admin accepte', pg_temp.ask(1, 'SELECT decide_join_application(''guild'', ''' || v_app || ''', true, ''Bienvenue'') ->> ''status'''), 'approved');
  PERFORM pg_temp.expect('acceptée par lui, la personne est membre',
    (SELECT status::text || ':' || right(reviewed_by_user_id::text, 1) || ':' || (reviewed_at IS NOT NULL) FROM guild_applications WHERE id = v_app::uuid) || ':'
    || (SELECT role::text FROM guild_members WHERE guild_id = 'f1000000-0000-4000-8000-0000000000a2' AND user_id = (p || '2')::uuid), 'APPROVED:1:true:MEMBER');
  PERFORM pg_temp.expect('une décision ne se refait pas', pg_temp.ask(1, 'SELECT decide_join_application(''guild'', ''' || v_app || ''', false)'), 'already_decided');
  v_app := (SELECT id::text FROM company_applications WHERE company_id = 'f1000000-0000-4000-8000-0000000000c1' AND applicant_user_id = (p || '5')::uuid);
  PERFORM pg_temp.expect('l''admin de l''organisation refuse : pas membre', pg_temp.ask(4, 'SELECT decide_join_application(''company'', ''' || v_app || ''', false) ->> ''status''') || ':'
    || (SELECT count(*) FROM company_members WHERE company_id = 'f1000000-0000-4000-8000-0000000000c1' AND user_id = (p || '5')::uuid), 'rejected:0');

  -- INVITE_ONLY
  PERFORM pg_temp.expect('guilde sur invitation, sans invitation : refus', pg_temp.ask(5, 'SELECT join_entity(''guild'', ' || a3 || ') ->> ''status'''), 'invite_required');
  PERFORM pg_temp.expect('pod sur invitation, sans invitation : refus', pg_temp.ask(5, 'SELECT join_entity(''pod'', ' || b2 || ') ->> ''status'''), 'invite_required');
  PERFORM pg_temp.expect('un jeton inventé : refus', pg_temp.ask(5, 'SELECT join_entity(''guild'', ' || a3 || ', NULL, ''abcdef'') ->> ''status'''), 'invite_invalid');
  PERFORM pg_temp.expect('un simple membre n''invite pas', pg_temp.ask(2, 'SELECT create_entity_invitation(''guild'', ' || a1 || ') ->> ''token'''), 'not_admin');
  PERFORM pg_temp.expect('un membre du pod non plus', pg_temp.ask(2, 'SELECT create_entity_invitation(''pod'', ' || b1 || ') ->> ''token'''), 'not_admin');
  v_token := pg_temp.ask(1, 'SELECT create_entity_invitation(''guild'', ' || a3 || ') ->> ''token''');
  PERFORM pg_temp.expect('l''admin obtient un jeton', (length(v_token) = 64)::text, 'true');
  PERFORM pg_temp.expect('seul son condensé est gardé', (SELECT count(*)::text FROM entity_invitations WHERE token_hash = v_token OR token_hash = entity_invitation_hash(v_token)), '1');
  PERFORM pg_temp.expect('le jeton d''une autre guilde ne vaut pas ici', pg_temp.ask(5, 'SELECT join_entity(''guild'', ' || a1 || ', NULL, ''' || v_token || ''') ->> ''status'''), 'invite_invalid');
  PERFORM pg_temp.expect('avec le jeton : membre', pg_temp.ask(5, 'SELECT join_entity(''guild'', ' || a3 || ', NULL, ''' || v_token || ''') ->> ''status''') || ':'
    || (SELECT role::text FROM guild_members WHERE guild_id = 'f1000000-0000-4000-8000-0000000000a3' AND user_id = (p || '5')::uuid), 'member:MEMBER');
  PERFORM pg_temp.expect('le jeton ne sert qu''une fois', pg_temp.ask(6, 'SELECT join_entity(''guild'', ' || a3 || ', NULL, ''' || v_token || ''') ->> ''status'''), 'invite_invalid');
  v_token := pg_temp.ask(1, 'SELECT create_entity_invitation(''guild'', ' || a3 || ') ->> ''token''');
  UPDATE entity_invitations SET expires_at = now() - interval '1 minute' WHERE token_hash = entity_invitation_hash(v_token);
  PERFORM pg_temp.expect('un jeton expiré : refus', pg_temp.ask(6, 'SELECT join_entity(''guild'', ' || a3 || ', NULL, ''' || v_token || ''') ->> ''status'''), 'invite_invalid');
  v_token := pg_temp.ask(3, 'SELECT create_entity_invitation(''pod'', ' || b2 || ') ->> ''token''');
  PERFORM pg_temp.expect('l''hôte invite dans son pod : membre, pas hôte', pg_temp.ask(6, 'SELECT join_entity(''pod'', ' || b2 || ', NULL, ''' || v_token || ''') ->> ''status''') || ':'
    || (SELECT role::text FROM pod_members WHERE pod_id = 'f1000000-0000-4000-8000-0000000000b2' AND user_id = (p || '6')::uuid), 'member:MEMBER');

  -- Invitation nominative
  PERFORM pg_temp.expect('l''admin invite une personne', (pg_temp.ask(1, 'SELECT create_entity_invitation(''guild'', ' || a3 || ', ''' || p || '6'') ->> ''id''') IS NOT NULL)::text, 'true');
  PERFORM pg_temp.expect('la personne voit son invitation, les autres non',
    pg_temp.ask(6, 'SELECT count(*) FROM entity_invitations WHERE entity_id = ' || a3) || ':' || pg_temp.ask(2, 'SELECT count(*) FROM entity_invitations WHERE entity_id = ' || a3), '1:0');
  PERFORM pg_temp.expect('personne n''écrit d''invitation à la main',
    pg_temp.ask(2, 'INSERT INTO entity_invitations (entity_type, entity_id, invited_user_id, created_by, expires_at) VALUES (''GUILD'', ' || a3 || ', ''' || p || '2'', ''' || p || '1'', now() + interval ''1 day'') RETURNING ''écrite'''), '42501');
  PERFORM pg_temp.expect('invitée : membre sans jeton', pg_temp.ask(6, 'SELECT join_entity(''guild'', ' || a3 || ') ->> ''status'''), 'member');
  PERFORM pg_temp.expect('l''invitation est consommée', (SELECT (used_at IS NOT NULL)::text || ':' || right(used_by::text, 1) FROM entity_invitations WHERE invited_user_id = (p || '6')::uuid AND entity_id = 'f1000000-0000-4000-8000-0000000000a3'), 'true:6');

  -- Guilde à cotisation : l'invitation vaut candidature acceptée, par qui a invité
  v_token := pg_temp.ask(1, 'SELECT create_entity_invitation(''guild'', ' || a5 || ') ->> ''token''');
  PERFORM pg_temp.expect('invitée dans une guilde à cotisation : membre et candidature acceptée par l''admin',
    pg_temp.ask(6, 'SELECT join_entity(''guild'', ' || a5 || ', NULL, ''' || v_token || ''') ->> ''status''') || ':'
    || (SELECT status::text || ':' || right(reviewed_by_user_id::text, 1) FROM guild_applications WHERE guild_id = 'f1000000-0000-4000-8000-0000000000a5' AND applicant_user_id = (p || '6')::uuid), 'member:APPROVED:1');
  v_token := pg_temp.ask(1, 'SELECT create_entity_invitation(''guild'', ' || a5 || ') ->> ''token''');
  PERFORM pg_temp.expect('invitée avec une candidature en attente : elle est close, pas doublée',
    pg_temp.ask(5, 'SELECT join_entity(''guild'', ' || a5 || ', NULL, ''' || v_token || ''') ->> ''status''') || ':'
    || (SELECT string_agg(status::text, ',') FROM guild_applications WHERE guild_id = 'f1000000-0000-4000-8000-0000000000a5' AND applicant_user_id = (p || '5')::uuid), 'member:APPROVED');

  -- Supprimée
  PERFORM pg_temp.expect('guilde supprimée : refus', pg_temp.ask(2, 'SELECT join_entity(''guild'', ' || a4 || ') ->> ''status'''), 'not_found');
  PERFORM pg_temp.expect('guilde inconnue : refus', pg_temp.ask(2, 'SELECT join_entity(''guild'', gen_random_uuid()) ->> ''status'''), 'not_found');

  -- Ajout par un admin
  PERFORM pg_temp.expect('un admin de la guilde ajoute un membre',
    pg_temp.ask(1, 'INSERT INTO guild_members (guild_id, user_id, role) VALUES (' || a1 || ', ''' || p || '6'', ''MEMBER'') RETURNING ''ajouté'''), 'ajouté');
  PERFORM pg_temp.expect('un simple membre n''ajoute personne',
    pg_temp.ask(2, 'INSERT INTO guild_members (guild_id, user_id, role) VALUES (' || a1 || ', ''' || p || '4'', ''MEMBER'') RETURNING ''ajouté'''), '42501');
  PERFORM pg_temp.expect('l''hôte du pod ajoute un membre',
    pg_temp.ask(3, 'INSERT INTO pod_members (pod_id, user_id, role) VALUES (' || b1 || ', ''' || p || '5'', ''MEMBER'') RETURNING ''ajouté'''), 'ajouté');
  PERFORM pg_temp.expect('un membre du pod n''ajoute personne, même pas en hôte',
    pg_temp.ask(2, 'INSERT INTO pod_members (pod_id, user_id, role) VALUES (' || b1 || ', ''' || p || '6'', ''HOST'') RETURNING ''ajouté'''), '42501');
  PERFORM pg_temp.expect('l''admin de l''organisation ajoute un membre',
    pg_temp.ask(4, 'INSERT INTO company_members (company_id, user_id, role) VALUES (' || c1 || ', ''' || p || '6'', ''member'') RETURNING ''ajouté'''), 'ajouté');
  INSERT INTO company_members (company_id, user_id, role) VALUES ('f1000000-0000-4000-8000-0000000000c1', (p || '2')::uuid, 'ADMIN');
  PERFORM pg_temp.expect('un admin d''organisation ne nomme pas un propriétaire (au-dessus de son rôle)',
    pg_temp.ask(2, 'INSERT INTO company_members (company_id, user_id, role) VALUES (' || c1 || ', ''' || p || '5'', ''owner'') RETURNING ''ajouté'''), '42501');
  PERFORM pg_temp.expect('il nomme un admin, son propre rôle',
    pg_temp.ask(2, 'INSERT INTO company_members (company_id, user_id, role) VALUES (' || c1 || ', ''' || p || '5'', ''admin'') RETURNING ''ajouté'''), 'ajouté');

  -- Création : le créateur s'inscrit responsable
  INSERT INTO guilds (id, name, created_by_user_id) VALUES ('f1000000-0000-4000-8000-0000000000a6', 'Guilde neuve (rejoindre serveur)', (p || '5')::uuid);
  PERFORM pg_temp.expect('qui crée une guilde s''y inscrit admin',
    pg_temp.ask(5, 'INSERT INTO guild_members (guild_id, user_id, role) VALUES (''f1000000-0000-4000-8000-0000000000a6'', ''' || p || '5'', ''ADMIN'') RETURNING ''ajouté'''), 'ajouté');
  INSERT INTO pods (id, name, creator_id) VALUES ('f1000000-0000-4000-8000-0000000000b3', 'Pod neuf (rejoindre serveur)', (p || '5')::uuid);
  PERFORM pg_temp.expect('qui crée un pod s''y inscrit hôte',
    pg_temp.ask(5, 'INSERT INTO pod_members (pod_id, user_id, role) VALUES (''f1000000-0000-4000-8000-0000000000b3'', ''' || p || '5'', ''HOST'') RETURNING ''ajouté'''), 'ajouté');
  INSERT INTO companies (id, name, contact_user_id, org_type) VALUES ('f1000000-0000-4000-8000-0000000000c2', 'Organisation neuve (rejoindre serveur)', (p || '6')::uuid, 'other');
  PERFORM pg_temp.expect('qui crée une organisation (contact) s''y inscrit propriétaire',
    pg_temp.ask(6, 'INSERT INTO company_members (company_id, user_id, role) VALUES (''f1000000-0000-4000-8000-0000000000c2'', ''' || p || '6'', ''owner'') RETURNING ''ajouté'''), 'ajouté');
  PERFORM pg_temp.expect('propriétaire désormais, il y ajoute un membre',
    pg_temp.ask(6, 'INSERT INTO company_members (company_id, user_id, role) VALUES (''f1000000-0000-4000-8000-0000000000c2'', ''' || p || '2'', ''member'') RETURNING ''ajouté'''), 'ajouté');
  PERFORM pg_temp.expect('une autre personne ne s''inscrit pas dans l''organisation d''un autre',
    pg_temp.ask(5, 'INSERT INTO company_members (company_id, user_id, role) VALUES (''f1000000-0000-4000-8000-0000000000c2'', ''' || p || '5'', ''member'') RETURNING ''ajouté'''), '42501');

  -- Quitter
  PERFORM pg_temp.expect('on quitte une guilde', pg_temp.ask(2, 'WITH d AS (DELETE FROM guild_members WHERE guild_id = ' || a1 || ' AND user_id = ''' || p || '2'' RETURNING 1) SELECT count(*) FROM d'), '1');
  PERFORM pg_temp.expect('on quitte un pod', pg_temp.ask(2, 'WITH d AS (DELETE FROM pod_members WHERE pod_id = ' || b1 || ' AND user_id = ''' || p || '2'' RETURNING 1) SELECT count(*) FROM d'), '1');
  PERFORM pg_temp.expect('on quitte une organisation', pg_temp.ask(6, 'WITH d AS (DELETE FROM company_members WHERE company_id = ' || c1 || ' AND user_id = ''' || p || '6'' RETURNING 1) SELECT count(*) FROM d'), '1');
  PERFORM pg_temp.expect('un admin de la guilde retire un membre', pg_temp.ask(1, 'WITH d AS (DELETE FROM guild_members WHERE guild_id = ' || a1 || ' AND user_id = ''' || p || '6'' RETURNING 1) SELECT count(*) FROM d'), '1');

  -- Plus aucune règle d'insertion ouverte
  PERFORM pg_temp.expect('trois règles d''ajout seulement, toutes réservées aux responsables',
    (SELECT string_agg(policyname, ' | ' ORDER BY policyname) FROM pg_policies WHERE schemaname = 'public' AND permissive = 'PERMISSIVE' AND cmd IN ('INSERT', 'ALL')
       AND tablename IN ('guild_members', 'company_members', 'pod_members', 'guild_applications', 'company_applications', 'pod_applications')),
    'Company admins add members | Guild admins add members | Pod hosts add members');
END $$;

ROLLBACK;
