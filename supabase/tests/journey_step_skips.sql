-- « Mes parcours » : passer une étape (20270116190000_journey_step_skips.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/journey_step_skips.sql
-- Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
-- 1 la porteuse d'une initiative · 2 une autre personne
INSERT INTO auth.users (id, email, aud, role)
SELECT ('f6000000-0000-4000-8000-00000000000' || n)::uuid, 'p' || n || '@passer.test', 'authenticated', 'authenticated' FROM generate_series(1, 2) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@passer.test' ON CONFLICT DO NOTHING;
-- Une quête hors guilde, présentée, sans image ni besoin ni équipe : parcours « initiative ».
INSERT INTO public.quests (id, title, created_by_user_id, description)
VALUES ('f6000000-0000-4000-8000-0000000000a1', 'Quête Passer Témoin', 'f6000000-0000-4000-8000-000000000001', 'Une vraie présentation.');

CREATE FUNCTION pg_temp.ask(n int, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', format('{"sub":"f6000000-0000-4000-8000-00000000000%s","role":"authenticated"}', n), true);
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

CREATE FUNCTION pg_temp.steps(n int) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.ask(n, $q$SELECT string_agg((e ->> 'key') || ':' || (e ->> 'done') || ':' || (e ->> 'skipped'), ',')
    FROM my_journeys() j, jsonb_array_elements(j.steps) e
    WHERE j.journey = 'initiative' AND j.context_id = 'f6000000-0000-4000-8000-0000000000a1'$q$)
$$;

SELECT pg_temp.expect('chaque étape dit si elle est passée',
  pg_temp.steps(1), 'presentation:true:false,picture:false:false,first_need:false:false,team:false:false');

SELECT pg_temp.expect('la porteuse passe l''image',
  pg_temp.ask(1, $q$INSERT INTO journey_step_skips (journey, context_key, step_key)
    VALUES ('initiative', 'f6000000-0000-4000-8000-0000000000a1', 'picture') RETURNING step_key$q$), 'picture');
SELECT pg_temp.expect('l''image est marquée passée, pas faite',
  pg_temp.steps(1), 'presentation:true:false,picture:false:true,first_need:false:false,team:false:false');

SELECT pg_temp.expect('une autre personne ne voit pas ce choix',
  pg_temp.ask(2, 'SELECT count(*)::text FROM journey_step_skips'), '0');
SELECT pg_temp.expect('ni ne l''efface',
  pg_temp.ask(2, 'WITH d AS (DELETE FROM journey_step_skips RETURNING 1) SELECT count(*)::text FROM d'), '0');
SELECT pg_temp.expect('ni ne passe une étape au nom de la porteuse',
  pg_temp.ask(2, $q$INSERT INTO journey_step_skips (user_id, journey, context_key, step_key)
    VALUES ('f6000000-0000-4000-8000-000000000001', 'initiative', 'f6000000-0000-4000-8000-0000000000a1', 'team') RETURNING step_key$q$), '42501');

SELECT pg_temp.expect('quand toutes les étapes restantes sont passées, le parcours n''est plus en cours',
  pg_temp.ask(1, $q$WITH i AS (INSERT INTO journey_step_skips (journey, context_key, step_key)
      VALUES ('initiative', 'f6000000-0000-4000-8000-0000000000a1', 'first_need'),
             ('initiative', 'f6000000-0000-4000-8000-0000000000a1', 'team') RETURNING 1)
    SELECT count(*)::text FROM i$q$), '2');
SELECT pg_temp.expect('… et disparaît de my_journeys()', pg_temp.steps(1), NULL);

SELECT pg_temp.expect('reprendre une étape la fait revenir',
  pg_temp.ask(1, $q$WITH d AS (DELETE FROM journey_step_skips WHERE step_key = 'team' RETURNING 1) SELECT count(*)::text FROM d$q$), '1');
SELECT pg_temp.expect('le parcours revient avec l''équipe à faire',
  pg_temp.steps(1), 'presentation:true:false,picture:false:true,first_need:false:true,team:false:false');

SELECT pg_temp.expect('un visiteur sans compte n''y touche pas',
  (SELECT has_table_privilege('anon', 'public.journey_step_skips', 'SELECT')::text), 'false');

ROLLBACK;
