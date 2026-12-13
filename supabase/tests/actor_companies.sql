-- Fiches d'acteurs sans gestionnaire et leur revendication (20270116160000_actor_companies.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/actor_companies.sql
-- Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
-- 1 l'autrice du dossier · 2 la structure qui revendique · 3 une autre personne · 4 un admin de la plateforme
INSERT INTO auth.users (id, email, aud, role)
SELECT ('f4000000-0000-4000-8000-00000000000' || n)::uuid, 'p' || n || '@acteurs.test', 'authenticated', 'authenticated' FROM generate_series(1, 4) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@acteurs.test' ON CONFLICT DO NOTHING;
INSERT INTO public.user_roles (user_id, role) VALUES ('f4000000-0000-4000-8000-000000000004', 'admin');
INSERT INTO public.integration_drafts (id, user_id, org_key, format, payload)
VALUES ('f4000000-0000-4000-8000-0000000000d1', 'f4000000-0000-4000-8000-000000000001', 'acteurs-test', 'ctg-integration/0.1', '{}'::jsonb);

CREATE FUNCTION pg_temp.ask(n int, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', format('{"sub":"f4000000-0000-4000-8000-00000000000%s","role":"authenticated"}', n), true);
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

SELECT pg_temp.expect('seule l''autrice du dossier crée la fiche de ses acteurs',
  pg_temp.ask(3, 'SELECT create_actor_company(''f4000000-0000-4000-8000-0000000000d1'', ''Fédération de test acteurs'')::text'), '42501');

DO $$
DECLARE c text; again text; r text;
BEGIN
  c := pg_temp.ask(1, 'SELECT create_actor_company(''f4000000-0000-4000-8000-0000000000d1'', ''Fédération de test acteurs'', ''https://www.federation-acteurs.test/accueil'', NULL, ''f4000000-0000-4000-8000-0000000000c1'')::text');
  PERFORM pg_temp.expect('la fiche est créée à l''id choisi par la page', c, 'f4000000-0000-4000-8000-0000000000c1');
  PERFORM pg_temp.expect('sans gestionnaire, en attente de revendication',
    (SELECT (awaiting_claim AND contact_user_id IS NULL AND NOT EXISTS (SELECT 1 FROM company_members WHERE company_id = c::uuid))::text FROM companies WHERE id = c::uuid), 'true');
  again := pg_temp.ask(1, 'SELECT create_actor_company(''f4000000-0000-4000-8000-0000000000d1'', ''fédération de test ACTEURS'')::text');
  PERFORM pg_temp.expect('le même nom reprend la fiche, jamais une seconde', again, c);
  again := pg_temp.ask(1, 'SELECT create_actor_company(''f4000000-0000-4000-8000-0000000000d1'', ''FWB test'', ''https://federation-acteurs.test'')::text');
  PERFORM pg_temp.expect('le même site reprend la fiche', again, c);
  PERFORM pg_temp.expect('personne ne lit la trace depuis le navigateur',
    pg_temp.ask(1, 'SELECT count(*)::text FROM actor_company_origins'), '42501');
  PERFORM pg_temp.expect('l''autrice ne retire pas la marque « sans gestionnaire »',
    pg_temp.ask(1, format('UPDATE companies SET awaiting_claim = false WHERE id = %L RETURNING 1::text', c)), NULL);
  PERFORM pg_temp.expect('la marque est toujours là',
    (SELECT awaiting_claim::text FROM companies WHERE id = c::uuid), 'true');

  PERFORM pg_temp.ask(2, format('SELECT request_company_claim(%L, ''Directrice'')::text', c));
  PERFORM pg_temp.ask(3, format('SELECT request_company_claim(%L, NULL)::text', c));
  PERFORM pg_temp.expect('les admins de la plateforme sont prévenus, dans leur langue',
    (SELECT count(*)::text FROM notifications WHERE user_id = 'f4000000-0000-4000-8000-000000000004' AND type = 'COMPANY_CLAIM_REQUESTED'
       AND data->'i18n'->>'key' = 'companyClaimRequested'), '2');
  PERFORM pg_temp.expect('chacun ne lit que sa demande',
    pg_temp.ask(2, format('SELECT count(*)::text FROM company_claim_requests WHERE company_id = %L', c)), '1');
  PERFORM pg_temp.expect('la demande apparaît dans « À traiter »',
    pg_temp.ask(4, 'SELECT count(*)::text FROM platform_pending_actions() WHERE kind = ''company_claim'''), '2');
  r := (SELECT id::text FROM company_claim_requests WHERE company_id = c::uuid AND user_id = 'f4000000-0000-4000-8000-000000000002');
  PERFORM pg_temp.expect('la structure ne se donne pas la fiche elle-même',
    pg_temp.ask(2, format('SELECT decide_company_claim(%L, true)::text', r)), '42501');
  PERFORM pg_temp.ask(4, format('SELECT decide_company_claim(%L, true)::text', r));
  PERFORM pg_temp.expect('acceptée : elle gère la fiche, qui n''attend plus',
    (SELECT (NOT awaiting_claim AND public.is_company_admin(id, 'f4000000-0000-4000-8000-000000000002'))::text FROM companies WHERE id = c::uuid), 'true');
  PERFORM pg_temp.expect('les autres demandes sont refermées',
    (SELECT string_agg(status, ',' ORDER BY status) FROM company_claim_requests WHERE company_id = c::uuid), 'accepted,refused');
  PERFORM pg_temp.expect('une fiche gérée ne se revendique plus',
    pg_temp.ask(3, format('SELECT request_company_claim(%L, NULL)::text', c)), '22023');
END $$;
ROLLBACK;
