-- Sécurité de la page « Rejoindre » (20261208090000_join_onboarding.sql) : doublons, siège d'un tiers, demandes à examiner.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/join_onboarding_rls.sql
-- À lancer sur une base locale ou de préproduction. Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
SELECT set_config('request.jwt.claims', '{"sub":"f0000000-0000-4000-8000-000000000001"}', true);
-- 1 admin de la guilde · 2 occupant d'un siège offert · 3 responsable du GAL · 4 autre personne · 5 responsable de l'asbl
INSERT INTO auth.users (id, email, aud, role)
SELECT ('f0000000-0000-4000-8000-00000000000' || n)::uuid, 'p' || n || '@rejoindre.test', 'authenticated', 'authenticated' FROM generate_series(1, 5) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@rejoindre.test' ON CONFLICT DO NOTHING;
INSERT INTO public.guilds (id, name, created_by_user_id, enable_membership)
VALUES ('f0000000-0000-4000-8000-0000000000a1', 'Guilde de test (rejoindre)', 'f0000000-0000-4000-8000-000000000001', true);
INSERT INTO public.guild_members (guild_id, user_id, role) VALUES ('f0000000-0000-4000-8000-0000000000a1', 'f0000000-0000-4000-8000-000000000001', 'ADMIN') ON CONFLICT DO NOTHING;
INSERT INTO public.guild_members (guild_id, user_id, role) VALUES ('f0000000-0000-4000-8000-0000000000a1', 'f0000000-0000-4000-8000-000000000002', 'MEMBER');
INSERT INTO public.companies (id, name, website_url, registration_number, org_type) VALUES
  ('f0000000-0000-4000-8000-0000000000c1', 'GAL de test rejoindre', 'https://www.gal-rejoindre.test/accueil', 'BE 0123.456.789', 'territorial_partner'),
  ('f0000000-0000-4000-8000-0000000000c2', 'Asbl de test rejoindre', 'https://facebook.com/asbl', NULL, 'other');
INSERT INTO public.company_members (company_id, user_id, role) VALUES
  ('f0000000-0000-4000-8000-0000000000c1', 'f0000000-0000-4000-8000-000000000003', 'ADMIN'),
  ('f0000000-0000-4000-8000-0000000000c2', 'f0000000-0000-4000-8000-000000000005', 'ADMIN');
INSERT INTO public.guild_membership_codes (id, guild_id, code, slot, position, plan_code, payer_user_id, stripe_subscription_id, payer_entity_type, payer_entity_id, destination, redeemed_by_user_id, redeemed_at, valid_until)
VALUES
  ('f0000000-0000-4000-8000-0000000000e1', 'f0000000-0000-4000-8000-0000000000a1', 'TEST-REJO-0001', 'extra_person', 1, 'adhesion', 'f0000000-0000-4000-8000-000000000003', 'sub_test_rejoindre',
   'COMPANY', 'f0000000-0000-4000-8000-0000000000c1', 'tiers', 'f0000000-0000-4000-8000-000000000002', now(), now() + interval '300 days'),
  ('f0000000-0000-4000-8000-0000000000e2', 'f0000000-0000-4000-8000-0000000000a1', 'TEST-REJO-0002', 'extra_person', 2, 'adhesion', 'f0000000-0000-4000-8000-000000000003', 'sub_test_rejoindre',
   'COMPANY', 'f0000000-0000-4000-8000-0000000000c1', 'membres', NULL, NULL, now() + interval '300 days');

-- Résultat d'une requête d'une seule valeur, lancée par la personne n ; code d'erreur en cas de refus.
CREATE FUNCTION pg_temp.ask(n int, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', format('{"sub":"f0000000-0000-4000-8000-00000000000%s","role":"authenticated"}', n), true);
  SET LOCAL ROLE authenticated;
  BEGIN
    EXECUTE q INTO v_out;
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
  g text := '''f0000000-0000-4000-8000-0000000000a1'''; gal text := '''f0000000-0000-4000-8000-0000000000c1'''; asbl text := '''f0000000-0000-4000-8000-0000000000c2''';
  seat text := '''f0000000-0000-4000-8000-0000000000e1'''; p text := 'f0000000-0000-4000-8000-00000000000';
  find text := 'SELECT string_agg(name || '':'' || same || '':'' || is_mine || '':'' || can_order || '':'' || has_seats, '','') FROM search_join_entities(' || g || ', ';
  make text := 'SELECT create_join_entity(' || g || ', ';
  t uuid; v_place text; k text;
BEGIN
  INSERT INTO territories (name, level) VALUES ('Commune de test rejoindre', 'TOWN') RETURNING id INTO t;

  -- Chercher
  PERFORM pg_temp.expect('trouvée par des mots du nom, sans accents ni ordre', pg_temp.ask(4, find || '''rejoindre gal'')'), 'GAL de test rejoindre:false:false:false:true');
  PERFORM pg_temp.expect('trouvée par son site', pg_temp.ask(4, find || '''zz'', ''gal-rejoindre.test'')'), 'GAL de test rejoindre:true:false:false:true');
  PERFORM pg_temp.expect('trouvée par son numéro', pg_temp.ask(3, find || '''zz'', NULL, ''be0123456789'')'), 'GAL de test rejoindre:true:true:true:true');
  PERFORM pg_temp.expect('une page Facebook ne prouve rien', pg_temp.ask(4, find || '''zz'', ''https://www.facebook.com/autre'')'), NULL);
  PERFORM pg_temp.expect('la guilde elle-même n''est pas proposée', pg_temp.ask(4, find || '''Guilde de test (rejoindre)'')'), NULL);
  PERFORM pg_temp.expect('sans connexion, pas de recherche', has_function_privilege('anon', 'search_join_entities(uuid, text, text, text)', 'EXECUTE')::text, 'false');

  -- Commander pour une entité
  PERFORM pg_temp.expect('entité sans siège ni référent : qui veut payer peut commander', pg_temp.ask(4, find || '''asbl de test rejoindre'')'), 'Asbl de test rejoindre:true:false:true:false');
  PERFORM pg_temp.expect('entité qui a déjà des sièges : jeton ou adhésion individuelle',
    can_order_seats('f0000000-0000-4000-8000-0000000000a1', 'COMPANY', 'f0000000-0000-4000-8000-0000000000c1', (p || '4')::uuid), 'has_seats');

  INSERT INTO guild_seat_orders (guild_id, plan_code, payer_entity_type, payer_entity_id, ordered_by, seats_members, unit_amount_cents, payment_method, amount_due_cents, billing, reference)
  VALUES ('f0000000-0000-4000-8000-0000000000a1', 'adhesion', 'COMPANY', 'f0000000-0000-4000-8000-0000000000c2', (p || '4')::uuid, 1, 10000, 'transfer', 10000, '{}', 'TEST-REJO');
  PERFORM pg_temp.expect('virement attendu : la personne qui l''a demandé n''est pas renvoyée ailleurs, une autre si',
    can_order_seats('f0000000-0000-4000-8000-0000000000a1', 'COMPANY', 'f0000000-0000-4000-8000-0000000000c2', (p || '4')::uuid) || ':'
    || can_order_seats('f0000000-0000-4000-8000-0000000000a1', 'COMPANY', 'f0000000-0000-4000-8000-0000000000c2', (p || '2')::uuid), 'ok:has_seats');

  -- Créer
  PERFORM pg_temp.expect('même nom : à confirmer', pg_temp.ask(4, make || '''{"kind":"association","name":"GAL de TEST, rejoindre"}'') ->> ''status'''), 'duplicate');
  PERFORM pg_temp.expect('même numéro : refusé même confirmé', pg_temp.ask(4, make || '''{"kind":"association","name":"Autre nom","registration_number":"be 0123 456 789"}'', true) ->> ''status'''), 'duplicate');
  PERFORM pg_temp.expect('nature inconnue', pg_temp.ask(4, make || '''{"kind":"pirate","name":"Autre nom"}'')'), 'kind_missing');
  PERFORM pg_temp.expect('nom vide', pg_temp.ask(4, make || '''{"kind":"lieu","name":" - "}'')'), 'name_invalid');
  v_place := pg_temp.ask(2, make || '''{"kind":"lieu","name":"Lieu rejoindre","website":"lieu-rejoindre.test","territory_id":"' || t || '"}'') ->> ''entity_id''');
  PERFORM pg_temp.expect('lieu créé, avec sa nature et son territoire',
    (SELECT entity_kind('GUILD', v_place::uuid) || ':' || (SELECT count(*) FROM guild_territories WHERE guild_id = v_place::uuid AND territory_id = t)), 'lieu:1');
  PERFORM pg_temp.expect('qui le crée en est responsable', pg_temp.ask(2, 'SELECT is_my_entity(''GUILD'', ''' || v_place || ''')'), 'true');
  PERFORM pg_temp.expect('les autres non', pg_temp.ask(4, 'SELECT is_my_entity(''GUILD'', ''' || v_place || ''')'), 'false');
  PERFORM pg_temp.expect('l''import de Space2 retrouve ce lieu', (find_manual_place('LIEU Rejoindre', NULL, t)::text = v_place)::text, 'true');
  FOREACH k IN ARRAY ARRAY['fondation','acteur_public','acteur_prive','cooperative','association','enseignement','partenaire_territorial','autre'] LOOP
    PERFORM pg_temp.ask(4, make || '''{"kind":"' || k || '","name":"Nature rejoindre ' || k || '"}'')');
    PERFORM pg_temp.expect('nature relue telle quelle : ' || k, (SELECT entity_kind('COMPANY', id) FROM companies WHERE name = 'Nature rejoindre ' || k), k);
  END LOOP;

  -- Siège offert à un tiers
  PERFORM pg_temp.expect('l''occupant voit son siège', pg_temp.ask(2, 'SELECT destination || '':'' || payer_name FROM my_occupied_seats(' || g || ')'), 'tiers:GAL de test rejoindre');
  PERFORM pg_temp.expect('les autres non', pg_temp.ask(4, 'SELECT count(*) FROM my_occupied_seats(' || g || ')'), '0');
  PERFORM pg_temp.expect('qui a commandé voit les jetons à transmettre', pg_temp.ask(3, 'SELECT count(*) || '':'' || count(*) FILTER (WHERE used) FROM my_seat_tokens(' || g || ')'), '2:1');
  PERFORM pg_temp.expect('l''admin de la guilde n''y voit pas ceux des autres', pg_temp.ask(1, 'SELECT count(*) FROM my_seat_tokens(' || g || ')'), '0');
  PERFORM pg_temp.expect('nommer une entité pour le siège d''un autre', pg_temp.ask(4, 'SELECT name_seat_entity(' || seat || ', ''COMPANY'', ' || asbl || ')'), '42501');
  PERFORM pg_temp.expect('prendre le badge de l''entité qui paie', pg_temp.ask(2, 'SELECT name_seat_entity(' || seat || ', ''COMPANY'', ' || gal || ')'), 'payer_entity');
  PERFORM pg_temp.expect('entité d''une autre personne : à confirmer', pg_temp.ask(2, 'SELECT name_seat_entity(' || seat || ', ''COMPANY'', ' || asbl || ')'), 'pending');
  PERFORM pg_temp.expect('son responsable est prévenu', (SELECT count(*)::text FROM notifications WHERE user_id = (p || '5')::uuid AND type = 'GUILD_AFFILIATION_REQUESTED'), '1');
  PERFORM pg_temp.expect('il voit la demande', pg_temp.ask(5, 'SELECT string_agg(kind || '':'' || entity_name, '','') FROM entity_requests(' || g || ')'), 'badge:Asbl de test rejoindre');
  PERFORM pg_temp.expect('l''admin de la guilde aussi, faute de référent', pg_temp.ask(1, 'SELECT count(*) FROM entity_requests(' || g || ')'), '1');
  PERFORM pg_temp.expect('la personne qui demande, non', pg_temp.ask(2, 'SELECT count(*) FROM entity_requests(' || g || ')'), '0');
  PERFORM pg_temp.expect('elle change d''avis : le lieu qu''elle a créé', pg_temp.ask(2, 'SELECT name_seat_entity(' || seat || ', ''GUILD'', ''' || v_place || ''')'), 'validated');
  PERFORM pg_temp.expect('la demande précédente disparaît', pg_temp.ask(5, 'SELECT count(*) FROM entity_requests(' || g || ')'), '0');

  -- Compléter une fiche
  PERFORM pg_temp.expect('un tiers propose', pg_temp.ask(4, 'SELECT suggest_entity_details(' || g || ', ''COMPANY'', ' || asbl || ', ''' || t || ''', ''association'')'), 'pending');
  PERFORM pg_temp.ask(4, 'SELECT suggest_entity_details(' || g || ', ''COMPANY'', ' || asbl || ', ''' || t || ''', ''association'')');
  PERFORM pg_temp.expect('seul le responsable est prévenu, une seule fois', (SELECT string_agg(right(user_id::text, 1), ',') FROM notifications WHERE type = 'ENTITY_DETAILS_SUGGESTED'), '5');
  PERFORM pg_temp.expect('rien ne change avant la réponse', entity_kind('COMPANY', 'f0000000-0000-4000-8000-0000000000c2'), 'autre');
  PERFORM pg_temp.expect('l''admin d''une guilde sans lien avec l''entité ne décide pas', pg_temp.ask(1, 'SELECT decide_entity_suggestion((SELECT id FROM entity_requests(' || g || ')), true)'), '42501');
  PERFORM pg_temp.expect('lire la table directement', pg_temp.ask(4, 'SELECT count(*) FROM entity_suggestions'), '42501');
  PERFORM pg_temp.ask(5, 'SELECT decide_entity_suggestion((SELECT id FROM entity_requests(' || g || ') WHERE kind = ''details''), true)');
  PERFORM pg_temp.expect('le responsable accepte', entity_kind('COMPANY', 'f0000000-0000-4000-8000-0000000000c2') || ':' || (SELECT count(*) FROM company_territories WHERE company_id = 'f0000000-0000-4000-8000-0000000000c2'), 'association:1');
  PERFORM pg_temp.expect('rien de rempli n''est remplacé', pg_temp.ask(5, 'SELECT suggest_entity_details(' || g || ', ''COMPANY'', ' || asbl || ', ''' || t || ''', ''fondation'')'), 'known');
  PERFORM pg_temp.expect('le responsable complète sans attendre', pg_temp.ask(3, 'SELECT suggest_entity_details(' || g || ', ''COMPANY'', ' || gal || ', ''' || t || ''')'), 'saved');
  PERFORM pg_temp.expect('écrire dans une fiche sans passer par une demande', pg_temp.ask(4, 'SELECT fill_entity(''COMPANY'', ' || gal || ', ''' || t || ''', NULL)'), '42501');

  -- Référent nommé par un paiement
  PERFORM referent_from_payment('f0000000-0000-4000-8000-0000000000a1', 'COMPANY', 'f0000000-0000-4000-8000-0000000000c1', (p || '4')::uuid);
  PERFORM pg_temp.expect('le responsable de la fiche et l''admin de la guilde sont prévenus, pas la personne',
    (SELECT string_agg(right(user_id::text, 1), ',' ORDER BY user_id) FROM notifications WHERE type = 'GUILD_REFERENT_SET'), '1,3');
  PERFORM pg_temp.expect('les jetons passent au référent', pg_temp.ask(4, 'SELECT count(*) FROM my_seat_tokens(' || g || ')') || pg_temp.ask(3, 'SELECT count(*) FROM my_seat_tokens(' || g || ')'), '20');
  PERFORM pg_temp.expect('une autre personne ne peut plus commander pour l''entité', pg_temp.ask(2, find || '''gal rejoindre'')'), 'GAL de test rejoindre:false:false:false:true');

  -- Le référent (4) n'est pas admin de la fiche ; 3 l'est. Une commande en attente porte déjà ses sièges, comme pendant un paiement.
  PERFORM pg_temp.expect('adhésion en cours : un admin de la fiche qui ajoute des sièges ne prend pas le rôle',
    right(referent_from_payment('f0000000-0000-4000-8000-0000000000a1', 'COMPANY', 'f0000000-0000-4000-8000-0000000000c1', (p || '3')::uuid)::text, 1), '4');
  UPDATE guild_membership_codes SET valid_until = now() - interval '1 day' WHERE payer_entity_id = 'f0000000-0000-4000-8000-0000000000c1';
  INSERT INTO guild_seat_orders (id, guild_id, plan_code, payer_entity_type, payer_entity_id, ordered_by, seats_members, unit_amount_cents)
  VALUES ('f0000000-0000-4000-8000-0000000000d1', 'f0000000-0000-4000-8000-0000000000a1', 'adhesion', 'COMPANY', 'f0000000-0000-4000-8000-0000000000c1', (p || '3')::uuid, 1, 10000);
  INSERT INTO guild_membership_codes (guild_id, code, slot, position, plan_code, payer_user_id, stripe_subscription_id, payer_entity_type, payer_entity_id, destination, valid_until, order_id)
  VALUES ('f0000000-0000-4000-8000-0000000000a1', 'TEST-REJO-0003', 'extra_person', 1, 'adhesion', (p || '3')::uuid, 'sub_test_rejoindre_2',
    'COMPANY', 'f0000000-0000-4000-8000-0000000000c1', 'membres', now() + interval '300 days', 'f0000000-0000-4000-8000-0000000000d1');
  PERFORM pg_temp.expect('adhésion expirée : sans droits sur la fiche, pas de commande',
    can_order_seats('f0000000-0000-4000-8000-0000000000a1', 'COMPANY', 'f0000000-0000-4000-8000-0000000000c1', (p || '2')::uuid), 'referent_exists');
  PERFORM pg_temp.expect('adhésion expirée : sans droits sur la fiche, un paiement ne donne pas le rôle',
    right(referent_from_payment('f0000000-0000-4000-8000-0000000000a1', 'COMPANY', 'f0000000-0000-4000-8000-0000000000c1', (p || '2')::uuid)::text, 1), '4');
  DELETE FROM notifications WHERE type = 'GUILD_REFERENT_SET';
  PERFORM pg_temp.expect('adhésion expirée : un admin de la fiche commande et devient référent',
    can_order_seats('f0000000-0000-4000-8000-0000000000a1', 'COMPANY', 'f0000000-0000-4000-8000-0000000000c1', (p || '3')::uuid) || ':'
    || right(referent_from_payment('f0000000-0000-4000-8000-0000000000a1', 'COMPANY', 'f0000000-0000-4000-8000-0000000000c1', (p || '3')::uuid)::text, 1), 'ok:3');
  PERFORM pg_temp.expect('l''ancien référent et l''admin de la guilde sont prévenus',
    (SELECT string_agg(right(user_id::text, 1), ',' ORDER BY user_id) FROM notifications WHERE type = 'GUILD_REFERENT_SET'), '1,4');
  PERFORM pg_temp.expect('un seul référent, remplacement au journal, ancien badge gardé',
    (SELECT count(*) FROM guild_affiliations WHERE entity_id = 'f0000000-0000-4000-8000-0000000000c1' AND role = 'referent') || ':'
    || (SELECT count(*) FROM guild_affiliation_events WHERE entity_id = 'f0000000-0000-4000-8000-0000000000c1' AND action = 'referent_transferred' AND previous_user_id = (p || '4')::uuid) || ':'
    || (SELECT status FROM guild_affiliations WHERE entity_id = 'f0000000-0000-4000-8000-0000000000c1' AND role = 'membre' AND user_id = (p || '4')::uuid), '1:1:validated');
END $$;
SELECT 'Page Rejoindre : tous les tests passent' AS resultat;
ROLLBACK;
