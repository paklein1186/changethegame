-- Douze dossiers d'intégration en attente par personne (20270116090000_integration_drafts_twelve.sql) : le treizième
-- est refusé, un dossier mis en attente compte toujours, un dossier supprimé libère sa place, et redéposer le dossier
-- d'une organisation déjà en attente reste possible.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/integration_drafts_limit.sql
-- Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
INSERT INTO auth.users (id, email, aud, role)
VALUES ('f3000000-0000-4000-8000-000000000001', 'p1@douze.test', 'authenticated', 'authenticated');
INSERT INTO public.profiles (user_id, name) VALUES ('f3000000-0000-4000-8000-000000000001', 'p1') ON CONFLICT DO NOTHING;

CREATE FUNCTION pg_temp.ask(q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"sub":"f3000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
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
CREATE FUNCTION pg_temp.deposit(n int) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.ask(format('SELECT save_integration_draft(%L::jsonb, ''Claude'')',
    json_build_object('format', 'ctg-integration/0.1', 'organisation', json_build_object('nom', 'Réseau douze ' || n))::text))
$$;

DO $$
DECLARE i int; first_id text; d text;
BEGIN
  FOR i IN 1..12 LOOP
    d := pg_temp.deposit(i);
    IF i = 1 THEN first_id := d; END IF;
    PERFORM pg_temp.expect('dossier ' || i || ' accepté', length(d)::text, '36');
  END LOOP;
  PERFORM pg_temp.expect('le treizième est refusé', pg_temp.deposit(13), '22023');
  PERFORM pg_temp.expect('redéposer une organisation déjà en attente reste possible', length(pg_temp.deposit(12))::text, '36');

  PERFORM pg_temp.expect('mettre en attente',
    pg_temp.ask(format('WITH x AS (UPDATE integration_drafts SET held_at = now() WHERE id = %L RETURNING 1) SELECT count(*)::text FROM x', first_id)), '1');
  PERFORM pg_temp.expect('un dossier en attente compte toujours', pg_temp.deposit(13), '22023');

  PERFORM pg_temp.expect('supprimer un dossier',
    pg_temp.ask(format('WITH x AS (DELETE FROM integration_drafts WHERE id = %L RETURNING 1) SELECT count(*)::text FROM x', first_id)), '1');
  PERFORM pg_temp.expect('la place libérée accueille un nouveau dossier', length(pg_temp.deposit(13))::text, '36');
END $$;

ROLLBACK;
