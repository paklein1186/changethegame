-- Formes des dossiers d'intégration (20270115200000_integration_forms.sql) : mise en attente, porteur organisation,
-- acteurs de même nom.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/integration_forms.sql
-- Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
-- 1 personne qui intègre · 2 autre personne · 3 administratrice d'une organisation existante
INSERT INTO auth.users (id, email, aud, role)
SELECT ('f2000000-0000-4000-8000-00000000000' || n)::uuid, 'p' || n || '@formes.test', 'authenticated', 'authenticated' FROM generate_series(1, 3) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@formes.test' ON CONFLICT DO NOTHING;
INSERT INTO public.companies (id, name, contact_user_id) VALUES ('f2000000-0000-4000-8000-0000000000c1', 'Banque éthique de test formes', 'f2000000-0000-4000-8000-000000000003');
INSERT INTO public.company_members (company_id, user_id, role) VALUES ('f2000000-0000-4000-8000-0000000000c1', 'f2000000-0000-4000-8000-000000000003', 'owner');

CREATE FUNCTION pg_temp.ask(n int, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', format('{"sub":"f2000000-0000-4000-8000-00000000000%s","role":"authenticated"}', n), true);
  SET LOCAL ROLE authenticated;
  BEGIN
    EXECUTE q INTO v_out;
  EXCEPTION WHEN OTHERS THEN v_out := SQLSTATE;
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
DECLARE d text;
BEGIN
  d := pg_temp.ask(1, 'SELECT save_integration_draft(''{"format":"ctg-integration/0.1","organisation":{"nom":"Réseau formes"}}''::jsonb, ''Claude'')');
  PERFORM pg_temp.expect('le dossier est à traiter',
    pg_temp.ask(1, 'SELECT count(*)::text FROM home_pending_actions() WHERE kind = ''integration_draft'''), '1');
  PERFORM pg_temp.expect('un dossier pas encore validé n''est pas dans « Mes parcours » (20270116100000)',
    pg_temp.ask(1, 'SELECT count(*)::text FROM my_journeys() WHERE journey = ''network'''), '0');

  -- Mise en attente
  PERFORM pg_temp.expect('l''auteur le met en attente',
    pg_temp.ask(1, 'UPDATE integration_drafts SET held_at = now() WHERE id = ''' || d || ''' RETURNING 1::text'), '1');
  PERFORM pg_temp.expect('il quitte « À traiter »',
    pg_temp.ask(1, 'SELECT count(*)::text FROM home_pending_actions() WHERE kind = ''integration_draft'''), '0');
  PERFORM pg_temp.expect('il reste dans sa liste', pg_temp.ask(1, 'SELECT count(*)::text FROM integration_drafts WHERE id = ''' || d || ''''), '1');
  PERFORM pg_temp.expect('un tiers ne le met pas en attente',
    pg_temp.ask(2, 'WITH x AS (UPDATE integration_drafts SET held_at = NULL WHERE id = ''' || d || ''' RETURNING 1) SELECT count(*)::text FROM x'), '0');
  PERFORM pg_temp.expect('l''échéance reste fermée', pg_temp.ask(1, 'UPDATE integration_drafts SET expires_at = now() + interval ''9 years'' RETURNING 1::text'), '42501');

  -- Acteurs et organisation de même nom
  PERFORM pg_temp.expect('organisation de même nom, sans accents ni casse',
    pg_temp.ask(1, 'SELECT entity_type || '':'' || i_am_admin FROM find_integration_actor_matches(ARRAY[''banque ETHIQUE de test formes''])'), 'COMPANY:false');
  PERFORM pg_temp.expect('son administratrice la reconnaît comme sienne',
    pg_temp.ask(3, 'SELECT i_am_admin::text FROM find_integration_actor_matches(ARRAY[''Banque éthique de test formes''])'), 'true');

  -- Fin de validation avec une organisation pour porteur
  PERFORM pg_temp.expect('une organisation qu''on n''administre pas est refusée',
    pg_temp.ask(1, 'SELECT finish_integration_org(''' || d || ''', ''f2000000-0000-4000-8000-0000000000c1'', ''{}'')::text'), '42501');
END $$;

-- La personne 3 valide un dossier pour son organisation : la trace porte l'organisation, le brouillon disparaît.
DO $$
DECLARE d text; r text;
BEGIN
  d := pg_temp.ask(3, 'SELECT save_integration_draft(''{"format":"ctg-integration/0.1","organisation":{"nom":"Banque éthique de test formes","type":"banque_finance","porteur":"organisation"}}''::jsonb, ''Claude'')');
  r := pg_temp.ask(3, 'SELECT finish_integration_org(''' || d || ''', ''f2000000-0000-4000-8000-0000000000c1'', ''{"holder":"organisation"}'')::text');
  PERFORM pg_temp.expect('trace enregistrée', length(r)::text, '36');
END $$;
SELECT pg_temp.expect('la trace porte l''organisation et pas de guilde',
  (SELECT (company_id IS NOT NULL AND guild_id IS NULL)::text FROM integration_records WHERE company_id = 'f2000000-0000-4000-8000-0000000000c1'), 'true');
SELECT pg_temp.expect('son administratrice la lit',
  pg_temp.ask(3, 'SELECT count(*)::text FROM integration_records WHERE company_id = ''f2000000-0000-4000-8000-0000000000c1'''), '1');
SELECT pg_temp.expect('un tiers ne la lit pas',
  pg_temp.ask(2, 'SELECT count(*)::text FROM integration_records WHERE company_id = ''f2000000-0000-4000-8000-0000000000c1'''), '0');
SELECT pg_temp.expect('le brouillon a disparu',
  (SELECT count(*)::text FROM integration_drafts WHERE user_id = 'f2000000-0000-4000-8000-000000000003'), '0');
-- Thèmes d'une organisation (20270115210000) : un admin enregistré « ADMIN » comme « owner » les gère, un tiers non.
INSERT INTO public.topics (id, name, slug) VALUES ('f2000000-0000-4000-8000-0000000000d1', 'Thème formes', 'theme-formes-test');
INSERT INTO public.company_members (company_id, user_id, role) VALUES ('f2000000-0000-4000-8000-0000000000c1', 'f2000000-0000-4000-8000-000000000001', 'ADMIN');
SELECT pg_temp.expect('un admin « ADMIN » ajoute un thème',
  pg_temp.ask(1, 'INSERT INTO company_topics (company_id, topic_id) VALUES (''f2000000-0000-4000-8000-0000000000c1'', ''f2000000-0000-4000-8000-0000000000d1'') RETURNING 1::text'), '1');
SELECT pg_temp.expect('une propriétaire « owner » le retire',
  pg_temp.ask(3, 'WITH x AS (DELETE FROM company_topics WHERE company_id = ''f2000000-0000-4000-8000-0000000000c1'' RETURNING 1) SELECT count(*)::text FROM x'), '1');
SELECT pg_temp.expect('un tiers n''ajoute rien',
  pg_temp.ask(2, 'INSERT INTO company_topics (company_id, topic_id) VALUES (''f2000000-0000-4000-8000-0000000000c1'', ''f2000000-0000-4000-8000-0000000000d1'') RETURNING 1::text'), '42501');
-- Territoires d'une organisation (20270116120000) : la propriétaire « owner » les écrit, un tiers non.
SELECT pg_temp.expect('une propriétaire « owner » relie un territoire',
  pg_temp.ask(3, 'INSERT INTO company_territories (company_id, territory_id) SELECT ''f2000000-0000-4000-8000-0000000000c1'', id FROM territories ORDER BY id LIMIT 1 RETURNING 1::text'), '1');
SELECT pg_temp.expect('un tiers ne relie rien',
  pg_temp.ask(2, 'INSERT INTO company_territories (company_id, territory_id) SELECT ''f2000000-0000-4000-8000-0000000000c1'', id FROM territories ORDER BY id DESC LIMIT 1 RETURNING 1::text'), '42501');
-- Structure porteuse (20270116130000) : une organisation porte la guilde, une seule par guilde, jamais une guilde.
INSERT INTO public.guilds (id, name, created_by_user_id) VALUES ('f2000000-0000-4000-8000-0000000000a1', 'Guilde formes', 'f2000000-0000-4000-8000-000000000003');
INSERT INTO public.guild_members (guild_id, user_id, role) VALUES ('f2000000-0000-4000-8000-0000000000a1', 'f2000000-0000-4000-8000-000000000003', 'ADMIN');
INSERT INTO public.companies (id, name, contact_user_id) VALUES ('f2000000-0000-4000-8000-0000000000c2', 'Autre structure formes', 'f2000000-0000-4000-8000-000000000003');
INSERT INTO public.company_members (company_id, user_id, role) VALUES ('f2000000-0000-4000-8000-0000000000c2', 'f2000000-0000-4000-8000-000000000003', 'owner');
SELECT pg_temp.expect('l''administratrice des deux côtés relie sa structure porteuse',
  pg_temp.ask(3, 'SELECT request_guild_link(''f2000000-0000-4000-8000-0000000000a1'', ''COMPANY'', ''f2000000-0000-4000-8000-0000000000c1'', ''holder'')'), 'validated');
SELECT pg_temp.expect('redemander le même lien ne change rien',
  pg_temp.ask(3, 'SELECT request_guild_link(''f2000000-0000-4000-8000-0000000000a1'', ''COMPANY'', ''f2000000-0000-4000-8000-0000000000c1'', ''holder'')'), 'validated');
SELECT pg_temp.expect('une seconde structure porteuse est refusée',
  pg_temp.ask(3, 'SELECT request_guild_link(''f2000000-0000-4000-8000-0000000000a1'', ''COMPANY'', ''f2000000-0000-4000-8000-0000000000c2'', ''holder'')'), '23505');
SELECT pg_temp.expect('elle peut rester membre du réseau',
  pg_temp.ask(3, 'SELECT request_guild_link(''f2000000-0000-4000-8000-0000000000a1'', ''COMPANY'', ''f2000000-0000-4000-8000-0000000000c2'', ''member'')'), 'validated');
SELECT pg_temp.expect('une guilde ne porte pas une guilde',
  pg_temp.ask(3, 'SELECT request_guild_link(''f2000000-0000-4000-8000-0000000000a1'', ''GUILD'', id, ''holder'') FROM guilds WHERE id <> ''f2000000-0000-4000-8000-0000000000a1'' LIMIT 1'), '23514');
ROLLBACK;
