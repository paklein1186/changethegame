-- Revue des dossiers : chercher une autre fiche, « ce n'est pas la même » (20270116170000_integration_review_choices.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/integration_review_choices.sql
-- Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
-- 1 l'autrice du dossier · 2 une autre personne
INSERT INTO auth.users (id, email, aud, role)
SELECT ('f5000000-0000-4000-8000-00000000000' || n)::uuid, 'p' || n || '@revue.test', 'authenticated', 'authenticated' FROM generate_series(1, 2) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@revue.test' ON CONFLICT DO NOTHING;
INSERT INTO public.integration_drafts (id, user_id, org_key, format, payload)
VALUES ('f5000000-0000-4000-8000-0000000000d1', 'f5000000-0000-4000-8000-000000000001', 'revue-test', 'ctg-integration/0.1', '{}'::jsonb);
INSERT INTO public.guilds (id, name, created_by_user_id, is_draft)
VALUES ('f5000000-0000-4000-8000-0000000000a1', 'Collectif Revue Témoin', 'f5000000-0000-4000-8000-000000000001', false);
INSERT INTO public.guild_members (guild_id, user_id, role) VALUES ('f5000000-0000-4000-8000-0000000000a1', 'f5000000-0000-4000-8000-000000000001', 'ADMIN');
INSERT INTO public.companies (id, name, website_url) VALUES ('f5000000-0000-4000-8000-0000000000c1', 'Fondation Revue Témoin', 'https://fondation-revue.test');

CREATE FUNCTION pg_temp.ask(n int, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', format('{"sub":"f5000000-0000-4000-8000-00000000000%s","role":"authenticated"}', n), true);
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

SELECT pg_temp.expect('la recherche trouve une guilde par un bout de son nom, sans accents ni majuscules',
  pg_temp.ask(1, 'SELECT string_agg(kind || '':'' || i_am_admin::text, '','') FROM search_integration_entities(''revue temoin'', ARRAY[''guild''])'), 'guild:true');
SELECT pg_temp.expect('une autre personne la trouve sans l''administrer',
  pg_temp.ask(2, 'SELECT string_agg(i_am_admin::text, '','') FROM search_integration_entities(''Collectif Revue'', ARRAY[''guild''])'), 'false');
SELECT pg_temp.expect('seuls les types demandés sont cherchés',
  pg_temp.ask(1, 'SELECT string_agg(kind, '','' ORDER BY kind) FROM search_integration_entities(''Revue Témoin'', ARRAY[''company''])'), 'company');
SELECT pg_temp.expect('une lettre ne cherche rien',
  pg_temp.ask(1, 'SELECT count(*)::text FROM search_integration_entities(''r'', ARRAY[''guild'', ''company'', ''quest''])'), '0');
SELECT pg_temp.expect('un visiteur sans compte ne cherche pas',
  (SELECT has_function_privilege('anon', 'public.search_integration_entities(text, text[])', 'EXECUTE')::text), 'false');

DO $$
DECLARE same text; other text;
BEGIN
  same := pg_temp.ask(1, 'SELECT create_actor_company(''f5000000-0000-4000-8000-0000000000d1'', ''Fondation Revue Témoin'')::text');
  PERFORM pg_temp.expect('sans précision, le même nom reprend la fiche existante', same, 'f5000000-0000-4000-8000-0000000000c1');
  other := pg_temp.ask(1, 'SELECT create_actor_company(''f5000000-0000-4000-8000-0000000000d1'', ''Fondation Revue Témoin'', ''https://fondation-revue.test'', NULL, ''f5000000-0000-4000-8000-0000000000c2'', true)::text');
  PERFORM pg_temp.expect('« ce n''est pas la même » crée une seconde fiche à l''id choisi', other, 'f5000000-0000-4000-8000-0000000000c2');
  PERFORM pg_temp.expect('une reprise après échec rend la même fiche',
    pg_temp.ask(1, 'SELECT create_actor_company(''f5000000-0000-4000-8000-0000000000d1'', ''Fondation Revue Témoin'', NULL, NULL, ''f5000000-0000-4000-8000-0000000000c2'', true)::text'), other);
  PERFORM pg_temp.expect('l''ancienne signature à cinq paramètres a disparu',
    (SELECT count(*)::text FROM pg_proc WHERE proname = 'create_actor_company'), '1');
END $$;

ROLLBACK;
