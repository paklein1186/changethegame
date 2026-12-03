-- Sécurité des sièges, des badges d'appartenance et du rôle de référent (20261206090000_entity_affiliations.sql).
-- Chaque tentative est faite sous l'identité de la personne (rôle authenticated + jeton simulé), pas par l'écran :
-- un membre ne peut ni se déclarer payé, ni se donner un badge d'appartenance, ni se faire référent.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/entity_affiliations_rls.sql
-- À lancer sur une base locale ou de préproduction. Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
SELECT set_config('request.jwt.claims', '{"sub":"c0000000-0000-4000-8000-000000000001"}', true);
-- 1 admin de la guilde · 2 membre ordinaire · 3 référent · 4 responsable de la fiche de la coopérative · 5 autre membre
-- 6 admin d'une autre guilde · 7 personne hors de la guilde
INSERT INTO auth.users (id, email, aud, role)
SELECT ('c0000000-0000-4000-8000-00000000000' || n)::uuid, 'p' || n || '@affiliations.test', 'authenticated', 'authenticated' FROM generate_series(1, 7) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@affiliations.test' ON CONFLICT DO NOTHING;
INSERT INTO public.guilds (id, name, created_by_user_id, enable_membership) VALUES
  ('c0000000-0000-4000-8000-0000000000a1', 'Guilde de test (appartenances)', 'c0000000-0000-4000-8000-000000000001', true),
  ('c0000000-0000-4000-8000-0000000000a2', 'Autre guilde de test', 'c0000000-0000-4000-8000-000000000006', true);
INSERT INTO public.companies (id, name) VALUES
  ('c0000000-0000-4000-8000-0000000000c1', 'Coopérative de test'),
  ('c0000000-0000-4000-8000-0000000000c2', 'Association sans responsable');
INSERT INTO public.company_members (company_id, user_id, role)
VALUES ('c0000000-0000-4000-8000-0000000000c1', 'c0000000-0000-4000-8000-000000000004', 'ADMIN');
INSERT INTO public.follows (follower_id, target_type, target_id)
SELECT ('c0000000-0000-4000-8000-00000000000' || n)::uuid, 'GUILD', 'c0000000-0000-4000-8000-0000000000a1' FROM generate_series(2, 5) n;
INSERT INTO public.guild_membership_plans (guild_id, code, label, badge_codes) VALUES
  ('c0000000-0000-4000-8000-0000000000a1', 'adhesion', 'Adhésion', '{}');
-- Deux sièges payés par la coopérative, commandés par la personne 3.
INSERT INTO public.guild_membership_codes (guild_id, code, slot, position, plan_code, payer_user_id, stripe_subscription_id, payer_entity_type, payer_entity_id, destination)
SELECT 'c0000000-0000-4000-8000-0000000000a1', 'TEST-AFFI-000' || n, 'extra_person', n, 'adhesion', 'c0000000-0000-4000-8000-000000000003',
  'sub_test_affiliations', 'COMPANY', 'c0000000-0000-4000-8000-0000000000c1', CASE n WHEN 1 THEN 'membres' ELSE 'tiers' END FROM generate_series(1, 2) n;

-- Joue une requête au nom d'une personne ; renvoie « ok:<lignes> » ou le code de l'erreur.
CREATE FUNCTION pg_temp.try_as(n int, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_rows int; v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', format('{"sub":"c0000000-0000-4000-8000-00000000000%s","role":"authenticated"}', n), true);
  SET LOCAL ROLE authenticated;
  BEGIN
    EXECUTE q;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    v_out := 'ok:' || v_rows;
  EXCEPTION WHEN OTHERS THEN v_out := CASE WHEN SQLSTATE = '22023' THEN SQLERRM ELSE SQLSTATE END;
  END;
  RESET ROLE;
  RETURN v_out;
END $$;
CREATE FUNCTION pg_temp.expect(p_label text, p_got text, p_want text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_got IS DISTINCT FROM p_want THEN RAISE EXCEPTION 'ÉCHEC : % (attendu %, obtenu %)', p_label, p_want, p_got; END IF;
  RAISE NOTICE 'OK : %', p_label;
END $$;

DO $$
DECLARE
  g text := '''c0000000-0000-4000-8000-0000000000a1'''; c1 text := '''c0000000-0000-4000-8000-0000000000c1'''; c2 text := '''c0000000-0000-4000-8000-0000000000c2''';
  u text := '''c0000000-0000-4000-8000-00000000000'; req text; v uuid; r text;
BEGIN
  -- Se déclarer payé
  PERFORM pg_temp.expect('écrire sa formule payée', pg_temp.try_as(2, 'INSERT INTO user_guild_plans (user_id, guild_id, plan_code) VALUES (' || u || '2'',' || g || ',''adhesion'')'), '42501');
  PERFORM pg_temp.expect('se créer une adhésion de membre', pg_temp.try_as(2, 'INSERT INTO user_guild_memberships (user_id, guild_id, role) VALUES (' || u || '2'',' || g || ',''member'')'), '42501');
  PERFORM pg_temp.expect('entrer comme invité reste permis', pg_temp.try_as(2, 'INSERT INTO user_guild_memberships (user_id, guild_id, role) VALUES (' || u || '2'',' || g || ',''guest'')'), 'ok:1');
  PERFORM pg_temp.expect('passer de invité à membre', pg_temp.try_as(2, 'UPDATE user_guild_memberships SET role = ''member'' WHERE user_id = ' || u || '2'''), '42501');
  PERFORM pg_temp.expect('se fabriquer un siège', pg_temp.try_as(2, 'INSERT INTO guild_membership_codes (guild_id, code, slot, position, plan_code, payer_user_id, stripe_subscription_id) VALUES (' || g || ',''FAUX'',''extra_person'',9,''adhesion'',' || u || '2'',''faux'')'), '42501');
  PERFORM pg_temp.expect('occuper un siège sans jeton', pg_temp.try_as(2, 'UPDATE guild_membership_codes SET redeemed_by_user_id = ' || u || '2'''), '42501');
  PERFORM pg_temp.expect('changer l''entité qui paie, même pour la personne qui a commandé', pg_temp.try_as(3, 'UPDATE guild_membership_codes SET payer_entity_id = ' || c2), '42501');
  PERFORM pg_temp.expect('lire les jetons des autres', pg_temp.try_as(2, 'SELECT 1 FROM guild_membership_codes'), 'ok:0');

  -- Se donner un badge d'appartenance
  PERFORM pg_temp.expect('écrire son badge', pg_temp.try_as(2, 'INSERT INTO guild_affiliations (guild_id, user_id, entity_type, entity_id, status) VALUES (' || g || ',' || u || '2'',''COMPANY'',' || c1 || ',''validated'')'), '42501');
  PERFORM pg_temp.expect('demander sans être dans la guilde', pg_temp.try_as(7, 'SELECT request_affiliation(' || g || ',''COMPANY'',' || c1 || ')'), '42501');
  PERFORM pg_temp.expect('demander pour une entité inconnue', pg_temp.try_as(2, 'SELECT request_affiliation(' || g || ',''COMPANY'',' || g || ')'), 'Entity not found');
  PERFORM pg_temp.expect('demander un badge', pg_temp.try_as(2, 'SELECT request_affiliation(' || g || ',''COMPANY'',' || c1 || ')'), 'ok:1');
  SELECT id, status INTO v, r FROM guild_affiliations WHERE user_id = 'c0000000-0000-4000-8000-000000000002';
  req := 'SELECT decide_affiliation(''' || v || ''', true)';
  PERFORM pg_temp.expect('la demande attend', r, 'pending');
  PERFORM pg_temp.expect('valider sa propre demande', pg_temp.try_as(2, req), '42501');
  PERFORM pg_temp.expect('passer sa demande à validée', pg_temp.try_as(2, 'UPDATE guild_affiliations SET status = ''validated'''), '42501');
  PERFORM pg_temp.expect('un autre membre ne valide pas', pg_temp.try_as(5, req), '42501');
  PERFORM pg_temp.expect('l''admin d''une autre guilde ne valide pas', pg_temp.try_as(6, req), '42501');
  PERFORM pg_temp.expect('un autre membre ne voit pas la demande', pg_temp.try_as(5, 'SELECT 1 FROM guild_affiliations'), 'ok:0');
  PERFORM pg_temp.expect('refaire la demande ne la valide pas', pg_temp.try_as(2, 'SELECT request_affiliation(' || g || ',''COMPANY'',' || c1 || ')'), 'ok:1');

  -- Se faire référent
  PERFORM pg_temp.expect('écrire son rôle de référent', pg_temp.try_as(2, 'INSERT INTO guild_affiliations (guild_id, user_id, entity_type, entity_id, role, status) VALUES (' || g || ',' || u || '2'',''COMPANY'',' || c1 || ',''referent'',''validated'')'), '42501');
  PERFORM pg_temp.expect('se nommer soi-même', pg_temp.try_as(2, 'SELECT set_referent(' || g || ',''COMPANY'',' || c1 || ',' || u || '2'')'), '42501');
  PERFORM pg_temp.expect('se déclarer référent par paiement', pg_temp.try_as(2, 'SELECT referent_from_payment(' || g || ',''COMPANY'',' || c1 || ',' || u || '2'')'), '42501');
  PERFORM pg_temp.expect('sans référent, qui a commandé lit les jetons', pg_temp.try_as(3, 'SELECT 1 FROM guild_membership_codes'), 'ok:2');
  -- Le serveur a reçu le paiement de la personne 3
  PERFORM pg_temp.expect('qui paie devient référent', referent_from_payment('c0000000-0000-4000-8000-0000000000a1', 'COMPANY', 'c0000000-0000-4000-8000-0000000000c1', 'c0000000-0000-4000-8000-000000000003')::text, 'c0000000-0000-4000-8000-000000000003');
  PERFORM referent_from_payment('c0000000-0000-4000-8000-0000000000a1', 'COMPANY', 'c0000000-0000-4000-8000-0000000000c1', 'c0000000-0000-4000-8000-000000000003');
  PERFORM pg_temp.expect('avec le badge, une seule fois', (SELECT string_agg(role || ':' || status || ':' || source, ',' ORDER BY role) FROM guild_affiliations WHERE user_id = 'c0000000-0000-4000-8000-000000000003'), 'membre:validated:order,referent:validated:order');
  PERFORM pg_temp.expect('un second payeur ne prend pas le rôle', referent_from_payment('c0000000-0000-4000-8000-0000000000a1', 'COMPANY', 'c0000000-0000-4000-8000-0000000000c1', 'c0000000-0000-4000-8000-000000000005')::text, 'c0000000-0000-4000-8000-000000000003');
  PERFORM pg_temp.expect('il attend la confirmation du badge', (SELECT string_agg(role || ':' || status, ',') FROM guild_affiliations WHERE user_id = 'c0000000-0000-4000-8000-000000000005'), 'membre:pending');
  DELETE FROM guild_affiliations WHERE user_id = 'c0000000-0000-4000-8000-000000000005';

  -- Référent en place : c'est lui qui confirme, plus l'admin de la guilde
  PERFORM pg_temp.expect('l''admin ne confirme plus', pg_temp.try_as(1, req), '42501');
  PERFORM pg_temp.expect('transmettre à une personne non confirmée', pg_temp.try_as(3, 'SELECT set_referent(' || g || ',''COMPANY'',' || c1 || ',' || u || '2'')'), 'not_a_member');
  PERFORM pg_temp.expect('le référent confirme', pg_temp.try_as(3, req), 'ok:1');
  PERFORM pg_temp.expect('un membre confirmé ne prend pas le rôle', pg_temp.try_as(2, 'SELECT set_referent(' || g || ',''COMPANY'',' || c1 || ',' || u || '2'',''moi'')'), '42501');
  PERFORM pg_temp.expect('un membre confirmé ne lit pas les jetons', pg_temp.try_as(2, 'SELECT 1 FROM guild_membership_codes'), 'ok:0');
  PERFORM pg_temp.expect('le référent ne part pas sans transmettre', pg_temp.try_as(3, 'SELECT end_affiliation((SELECT id FROM guild_affiliations WHERE role = ''membre'' AND user_id = auth.uid()))'), 'is_referent');
  PERFORM pg_temp.expect('l''admin donne un motif', pg_temp.try_as(1, 'SELECT set_referent(' || g || ',''COMPANY'',' || c1 || ',' || u || '2'')'), 'reason_missing');
  CREATE TEMP TABLE seats_before AS SELECT * FROM guild_membership_codes WHERE stripe_subscription_id = 'sub_test_affiliations';
  PERFORM pg_temp.expect('transmettre et quitter', pg_temp.try_as(3, 'SELECT set_referent(' || g || ',''COMPANY'',' || c1 || ',' || u || '2'', NULL, true)'), 'ok:1');
  PERFORM pg_temp.expect('les sièges n''ont pas bougé', (SELECT count(*)::text FROM (SELECT * FROM seats_before EXCEPT SELECT * FROM guild_membership_codes) x), '0');
  PERFORM pg_temp.expect('le nouveau référent lit les jetons', pg_temp.try_as(2, 'SELECT 1 FROM guild_membership_codes'), 'ok:2');
  PERFORM pg_temp.expect('l''ancien ne les lit plus', pg_temp.try_as(3, 'SELECT 1 FROM guild_membership_codes'), 'ok:0');
  PERFORM pg_temp.expect('l''ancien ne reprend pas le rôle', pg_temp.try_as(3, 'SELECT set_referent(' || g || ',''COMPANY'',' || c1 || ',' || u || '3'',''retour'')'), '42501');
  PERFORM pg_temp.expect('un seul référent', (SELECT count(*)::text FROM guild_affiliations WHERE role = 'referent' AND status = 'validated' AND entity_id = 'c0000000-0000-4000-8000-0000000000c1'), '1');

  -- Journal
  PERFORM pg_temp.expect('le transfert est au journal', (SELECT user_id || ' ' || previous_user_id || ' ' || actor_user_id FROM guild_affiliation_events WHERE action = 'referent_transferred' AND guild_id = 'c0000000-0000-4000-8000-0000000000a1'),
    'c0000000-0000-4000-8000-000000000002 c0000000-0000-4000-8000-000000000003 c0000000-0000-4000-8000-000000000003');
  PERFORM pg_temp.expect('l''admin lit le journal', (pg_temp.try_as(1, 'SELECT 1 FROM guild_affiliation_events WHERE action = ''referent_transferred''')), 'ok:1');
  PERFORM pg_temp.expect('un tiers ne le lit pas', pg_temp.try_as(5, 'SELECT 1 FROM guild_affiliation_events'), 'ok:0');
  PERFORM pg_temp.expect('personne ne l''efface', pg_temp.try_as(1, 'DELETE FROM guild_affiliation_events'), '42501');
  PERFORM pg_temp.expect('personne ne l''écrit', pg_temp.try_as(1, 'INSERT INTO guild_affiliation_events (guild_id, entity_type, entity_id, action, user_id) VALUES (' || g || ',''COMPANY'',' || c1 || ',''accepted'',' || u || '5'')'), '42501');

  -- Entité sans référent ni responsable : un admin de la guilde confirme
  PERFORM pg_temp.expect('demande sans référent en place', pg_temp.try_as(5, 'SELECT request_affiliation(' || g || ',''COMPANY'',' || c2 || ')'), 'ok:1');
  SELECT id INTO v FROM guild_affiliations WHERE user_id = 'c0000000-0000-4000-8000-000000000005';
  PERFORM pg_temp.expect('l''admin d''une autre guilde ne décide pas', pg_temp.try_as(6, 'SELECT decide_affiliation(''' || v || ''', true)'), '42501');
  PERFORM pg_temp.expect('l''admin de la guilde accepte', pg_temp.try_as(1, 'SELECT decide_affiliation(''' || v || ''', true)'), 'ok:1');

  -- Responsable de la fiche : confirmé tout de suite
  PERFORM pg_temp.expect('responsable confirmé', pg_temp.try_as(4, 'SELECT request_affiliation(' || g || ',''COMPANY'',' || c1 || ')'), 'ok:1');
  PERFORM pg_temp.expect('avec son origine', (SELECT status || ':' || source FROM guild_affiliations WHERE user_id = 'c0000000-0000-4000-8000-000000000004'), 'validated:responsible');
  PERFORM pg_temp.expect('puis il quitte', pg_temp.try_as(4, 'SELECT end_affiliation((SELECT id FROM guild_affiliations WHERE user_id = auth.uid()))'), 'ok:1');

  -- Nature de l'entité : lue sur la fiche
  UPDATE companies SET org_type = 'foundation' WHERE id = 'c0000000-0000-4000-8000-0000000000c1';
  UPDATE companies SET org_type = 'texte libre' WHERE id = 'c0000000-0000-4000-8000-0000000000c2';
  PERFORM pg_temp.expect('une fondation et un type inconnu', entity_kind('COMPANY', 'c0000000-0000-4000-8000-0000000000c1') || ',' || entity_kind('COMPANY', 'c0000000-0000-4000-8000-0000000000c2'), 'fondation,autre');
  UPDATE companies SET org_type = 'public' WHERE id = 'c0000000-0000-4000-8000-0000000000c1';
  UPDATE companies SET org_type = 'public_sector' WHERE id = 'c0000000-0000-4000-8000-0000000000c2';
  PERFORM pg_temp.expect('les mots des deux écrans se valent', entity_kind('COMPANY', 'c0000000-0000-4000-8000-0000000000c1') || ',' || entity_kind('COMPANY', 'c0000000-0000-4000-8000-0000000000c2'), 'acteur_public,acteur_public');
  PERFORM pg_temp.expect('une guilde est un collectif', entity_kind('GUILD', 'c0000000-0000-4000-8000-0000000000a2'), 'collectif');
  UPDATE guilds SET type = 'NETWORK' WHERE id = 'c0000000-0000-4000-8000-0000000000a2';
  PERFORM pg_temp.expect('un réseau', entity_kind('GUILD', 'c0000000-0000-4000-8000-0000000000a2'), 'reseau');
  UPDATE guilds SET is_physical_place = true WHERE id = 'c0000000-0000-4000-8000-0000000000a2';
  PERFORM pg_temp.expect('l''option lieu l''emporte', entity_kind('GUILD', 'c0000000-0000-4000-8000-0000000000a2'), 'lieu');
  PERFORM pg_temp.expect('une fiche inconnue n''a pas de nature', entity_kind('COMPANY', 'c0000000-0000-4000-8000-0000000000a2'), NULL);

  -- Compte de la personne qui a commandé supprimé : les sièges de l'entité restent
  DELETE FROM auth.users WHERE id = 'c0000000-0000-4000-8000-000000000003';
  PERFORM pg_temp.expect('les sièges survivent au compte', pg_temp.try_as(2, 'SELECT 1 FROM guild_membership_codes WHERE payer_user_id IS NULL'), 'ok:2');
END $$;

-- Visiteur non connecté : rien de lisible, rien d'appelable.
DO $$ BEGIN
  IF has_table_privilege('anon', 'public.guild_affiliations', 'SELECT') OR has_table_privilege('anon', 'public.guild_affiliation_events', 'SELECT')
    OR has_function_privilege('anon', 'public.request_affiliation(uuid,text,uuid)', 'EXECUTE')
    OR has_function_privilege('anon', 'public.set_referent(uuid,text,uuid,uuid,text,boolean)', 'EXECUTE')
    OR has_function_privilege('authenticated', 'public.referent_from_payment(uuid,text,uuid,uuid)', 'EXECUTE')
    OR has_function_privilege('authenticated', 'public.entity_referent(uuid,text,uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'ÉCHEC : accès ouvert à un visiteur';
  END IF;
END $$;
SELECT 'Appartenances et référents : tous les tests passent' AS resultat;
ROLLBACK;
