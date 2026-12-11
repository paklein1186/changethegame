-- Brouillons et traces d'intégration d'un réseau par son IA (20270107090000_network_integration_drafts.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/integration_drafts_rls.sql
-- À lancer sur une base locale ou de préproduction. Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
-- 1 personne qui intègre son réseau · 2 autre personne · 3 administratrice d'une guilde existante
INSERT INTO auth.users (id, email, aud, role)
SELECT ('f1000000-0000-4000-8000-00000000000' || n)::uuid, 'p' || n || '@integrer.test', 'authenticated', 'authenticated' FROM generate_series(1, 3) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@integrer.test' ON CONFLICT DO NOTHING;
INSERT INTO public.guilds (id, name, website_url, created_by_user_id)
VALUES ('f1000000-0000-4000-8000-0000000000a1', 'Réseau Apprenant de test intégrer', 'https://www.integrer-reseau.test/a', 'f1000000-0000-4000-8000-000000000003');
INSERT INTO public.guild_members (guild_id, user_id, role) VALUES ('f1000000-0000-4000-8000-0000000000a1', 'f1000000-0000-4000-8000-000000000003', 'ADMIN') ON CONFLICT DO NOTHING;

CREATE FUNCTION pg_temp.ask(n int, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', format('{"sub":"f1000000-0000-4000-8000-00000000000%s","role":"authenticated"}', n), true);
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
  doc text := '''{"format":"ctg-integration/0.1","organisation":{"nom":"Réseau de test intégrer"},"quetes":[{"titre":"Q","besoins":[{"titre":"B"}]}]}''::jsonb';
  d text; g uuid;
BEGIN
  -- Dépôt
  d := pg_temp.ask(1, 'SELECT save_integration_draft(' || doc || ', ''Claude'')');
  PERFORM pg_temp.expect('dépôt par une personne connectée', length(d)::text, '36');
  PERFORM pg_temp.expect('format inconnu refusé', pg_temp.ask(1, 'SELECT save_integration_draft(''{"format":"x","organisation":{"nom":"R"}}'')'), 'Unknown format: call describe_integration_format');
  PERFORM pg_temp.expect('quête sans titre refusée', pg_temp.ask(1, 'SELECT save_integration_draft(''{"format":"ctg-integration/0.1","organisation":{"nom":"R"},"quetes":[{}]}'')'), 'Every quest needs a titre');
  PERFORM pg_temp.expect('même organisation : le brouillon est remplacé',
    pg_temp.ask(1, 'SELECT save_integration_draft(''{"format":"ctg-integration/0.1","organisation":{"nom":"RÉSEAU de test  intégrer"},"_progress":{"guild_id":"x"}}'')'), d);
  PERFORM pg_temp.expect('l''avancement envoyé par l''assistant est ignoré', pg_temp.ask(1, 'SELECT (payload ? ''_progress'')::text FROM integration_drafts WHERE id = ''' || d || ''''), 'false');

  -- Lecture et écriture
  PERFORM pg_temp.expect('un tiers ne lit pas le brouillon', pg_temp.ask(2, 'SELECT count(*)::text FROM integration_drafts WHERE id = ''' || d || ''''), '0');
  PERFORM pg_temp.expect('la personne corrige le contenu',
    pg_temp.ask(1, 'UPDATE integration_drafts SET payload = payload || ''{"_progress":{}}'' WHERE id = ''' || d || ''' RETURNING (payload ? ''_progress'')::text'), 'true');
  PERFORM pg_temp.expect('mais pas l''échéance', pg_temp.ask(1, 'UPDATE integration_drafts SET expires_at = now() + interval ''9 years'' RETURNING 1'), '42501');
  PERFORM pg_temp.expect('pas d''insertion directe',
    pg_temp.ask(1, 'INSERT INTO integration_drafts (user_id, org_key, format, payload) VALUES (auth.uid(), ''k'', ''ctg-integration/0.1'', ''{}'') RETURNING 1'), '42501');

  -- Recherche
  PERFORM pg_temp.expect('guilde de même nom, sans accents ni casse',
    pg_temp.ask(1, 'SELECT same || '':'' || i_am_admin || '':'' || claimable FROM find_integration_matches(''reseau apprenant de test INTEGRER'')'), 'true:false:false');
  PERFORM pg_temp.expect('guilde de même site, administrée',
    pg_temp.ask(3, 'SELECT same || '':'' || i_am_admin FROM find_integration_matches(''zz'', ''integrer-reseau.test'')'), 'true:true');

  -- Validation
  PERFORM pg_temp.expect('pas dans une guilde qu''on n''administre pas',
    pg_temp.ask(1, 'SELECT finish_integration(''' || d || ''', ''f1000000-0000-4000-8000-0000000000a1'', ''{}'')'), '42501');
  INSERT INTO guilds (name, created_by_user_id, created_at) VALUES ('Réseau de test intégrer', 'f1000000-0000-4000-8000-000000000001', now() + interval '1 second') RETURNING id INTO g;
  INSERT INTO guild_members (guild_id, user_id, role) VALUES (g, 'f1000000-0000-4000-8000-000000000001', 'ADMIN') ON CONFLICT DO NOTHING;
  PERFORM pg_temp.expect('un tiers ne valide pas mon brouillon', pg_temp.ask(2, 'SELECT finish_integration(''' || d || ''', ''' || g || ''', ''{}'')'), 'Dossier introuvable');
  PERFORM pg_temp.expect('validation dans la guilde créée', length(pg_temp.ask(1, 'SELECT finish_integration(''' || d || ''', ''' || g || ''', ''{"quests":[]}'')'))::text, '36');
  PERFORM pg_temp.expect('trace : guilde créée, à confirmer',
    pg_temp.ask(1, 'SELECT guild_created || '':'' || assistant || '':'' || (confirmed_by IS NULL) FROM integration_records WHERE guild_id = ''' || g || ''''), 'true:Claude:true');
  PERFORM pg_temp.expect('le brouillon est supprimé', pg_temp.ask(1, 'SELECT count(*)::text FROM integration_drafts WHERE id = ''' || d || ''''), '0');
  PERFORM pg_temp.expect('un tiers ne lit pas la trace', pg_temp.ask(2, 'SELECT count(*)::text FROM integration_records WHERE guild_id = ''' || g || ''''), '0');
END $$;
ROLLBACK;
