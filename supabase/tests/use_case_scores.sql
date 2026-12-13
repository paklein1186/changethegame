-- Cas d'usage déduits de la base (20270115100000_use_case_scores.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/use_case_scores.sql
-- Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
INSERT INTO auth.users (id, email, aud, role) VALUES
  ('f9900000-0000-4000-8000-000000000001', 'u1@cas.test', 'authenticated', 'authenticated'),
  ('f9900000-0000-4000-8000-000000000002', 'u2@cas.test', 'authenticated', 'authenticated');
INSERT INTO public.profiles (user_id, name) VALUES
  ('f9900000-0000-4000-8000-000000000001', 'u1'), ('f9900000-0000-4000-8000-000000000002', 'u2')
ON CONFLICT DO NOTHING;
-- u1 anime un réseau et un lieu.
INSERT INTO public.guilds (id, name, type, is_physical_place, created_by_user_id)
VALUES ('f9900000-0000-4000-8000-0000000000a1', 'Réseau test cas', 'NETWORK', false, 'f9900000-0000-4000-8000-000000000001'),
       ('f9900000-0000-4000-8000-0000000000a2', 'Lieu test cas', 'GUILD', true, 'f9900000-0000-4000-8000-000000000001');
INSERT INTO public.guild_members (guild_id, user_id, role) VALUES
  ('f9900000-0000-4000-8000-0000000000a1', 'f9900000-0000-4000-8000-000000000001', 'ADMIN'),
  ('f9900000-0000-4000-8000-0000000000a2', 'f9900000-0000-4000-8000-000000000001', 'ADMIN')
ON CONFLICT DO NOTHING;

CREATE FUNCTION pg_temp.ask(p_user text, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  IF p_user IS NULL THEN
    SET LOCAL ROLE anon;
  ELSE
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
  END IF;
  BEGIN
    EXECUTE q INTO v_out;
  EXCEPTION WHEN OTHERS THEN v_out := SQLSTATE;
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

SELECT pg_temp.expect('les signaux de la base se calculent pour chaque compte',
  (SELECT count(*)::text FROM public.use_case_signals('f9900000-0000-4000-8000-000000000001') WHERE use_case IN ('reseau', 'lieu')), '2');
SELECT pg_temp.expect('u1 : réseau reconnu',
  pg_temp.ask('f9900000-0000-4000-8000-000000000001', $q$SELECT score::text FROM public.use_case_scores() WHERE use_case = 'reseau'$q$), '3');
SELECT pg_temp.expect('u1 : lieu reconnu',
  pg_temp.ask('f9900000-0000-4000-8000-000000000001', $q$SELECT score::text FROM public.use_case_scores() WHERE use_case = 'lieu'$q$), '3');
SELECT pg_temp.expect('u2 ne voit que ses propres cas',
  coalesce(pg_temp.ask('f9900000-0000-4000-8000-000000000002', $q$SELECT string_agg(use_case, ',') FROM public.use_case_scores() WHERE use_case IN ('reseau', 'lieu')$q$), 'aucun'), 'aucun');
SELECT pg_temp.expect('un compte ne lit pas les signaux d''un autre',
  pg_temp.ask('f9900000-0000-4000-8000-000000000002', $q$SELECT count(*)::text FROM public.use_case_signals('f9900000-0000-4000-8000-000000000001')$q$), '42501');
SELECT pg_temp.expect('visiteur : use_case_scores refusée',
  pg_temp.ask(NULL, $q$SELECT count(*)::text FROM public.use_case_scores()$q$), '42501');
SELECT pg_temp.expect('membre : la mesure des admins est refusée',
  pg_temp.ask('f9900000-0000-4000-8000-000000000002', $q$SELECT public.use_case_coverage()::text$q$), '42501');
INSERT INTO public.user_roles (user_id, role) VALUES ('f9900000-0000-4000-8000-000000000001', 'admin') ON CONFLICT DO NOTHING;
SELECT pg_temp.expect('admin : la mesure rend des totaux',
  pg_temp.ask('f9900000-0000-4000-8000-000000000001',
    $q$SELECT CASE WHEN (v->>'accounts')::int >= 2 AND (v->>'recognized')::int >= 1 AND jsonb_typeof(v->'by_case') = 'array'
                   THEN 'ok' ELSE v::text END FROM (SELECT public.use_case_coverage() AS v) x$q$), 'ok');

SELECT 'Tous les contrôles des cas d''usage sont passés' AS resultat;
ROLLBACK;
