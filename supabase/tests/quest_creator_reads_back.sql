-- Création de quête relue par son créateur (20270115120000_quest_creator_reads_back.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/quest_creator_reads_back.sql
-- Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
INSERT INTO auth.users (id, email, aud, role) VALUES
  ('f9b00000-0000-4000-8000-000000000001', 'c1@quete.test', 'authenticated', 'authenticated'),
  ('f9b00000-0000-4000-8000-000000000002', 'c2@quete.test', 'authenticated', 'authenticated');
INSERT INTO public.profiles (user_id, name) VALUES
  ('f9b00000-0000-4000-8000-000000000001', 'c1'), ('f9b00000-0000-4000-8000-000000000002', 'c2')
ON CONFLICT DO NOTHING;

CREATE FUNCTION pg_temp.ask(p_user text, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN
    EXECUTE q INTO v_out;
  EXCEPTION WHEN OTHERS THEN v_out := SQLSTATE || ' ' || SQLERRM;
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

SELECT pg_temp.expect('le créateur crée et relit sa quête (insert … returning)',
  pg_temp.ask('f9b00000-0000-4000-8000-000000000001', $q$
    INSERT INTO public.quests (id, title, created_by_user_id, access_mode)
    VALUES ('f9b00000-0000-4000-8000-0000000000a1', 'Quête de test réservée', 'f9b00000-0000-4000-8000-000000000001', 'hidden')
    RETURNING 'créée'$q$), 'créée');
SELECT pg_temp.expect('un autre compte ne voit pas la quête réservée à l''équipe',
  pg_temp.ask('f9b00000-0000-4000-8000-000000000002', $q$SELECT count(*)::text FROM public.quests WHERE id = 'f9b00000-0000-4000-8000-0000000000a1'$q$), '0');
SELECT pg_temp.expect('personne ne crée au nom d''un autre',
  left(pg_temp.ask('f9b00000-0000-4000-8000-000000000002', $q$
    INSERT INTO public.quests (title, created_by_user_id) VALUES ('Usurpée', 'f9b00000-0000-4000-8000-000000000001') RETURNING 'créée'$q$), 5), '42501');

SELECT 'Tous les contrôles de création de quête sont passés' AS resultat;
ROLLBACK;
