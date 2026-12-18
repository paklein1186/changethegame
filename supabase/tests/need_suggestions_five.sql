-- Besoins supposés : 5 au plus par quête, arrêt par quête, seulement ses quêtes (20270119410000_need_suggestions_five.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/need_suggestions_five.sql
-- Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
INSERT INTO auth.users (id, email, aud, role) VALUES
  ('f9e00000-0000-4000-8000-000000000001', 'lead@besoins.test', 'authenticated', 'authenticated'),
  ('f9e00000-0000-4000-8000-000000000002', 'admin@besoins.test', 'authenticated', 'authenticated');
INSERT INTO public.profiles (user_id, name) VALUES
  ('f9e00000-0000-4000-8000-000000000001', 'lead'), ('f9e00000-0000-4000-8000-000000000002', 'admin plateforme')
ON CONFLICT DO NOTHING;
INSERT INTO public.user_roles (user_id, role) VALUES ('f9e00000-0000-4000-8000-000000000002', 'admin');
INSERT INTO public.quests (id, title, created_by_user_id, access_mode, entry_mode)
VALUES ('f9e00000-0000-4000-8000-0000000000a1', 'Quête besoins', 'f9e00000-0000-4000-8000-000000000001', 'public', 'ouvert');

CREATE FUNCTION pg_temp.ask(p_user text, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN EXECUTE q INTO v_out; EXCEPTION WHEN OTHERS THEN v_out := SQLSTATE; END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  RETURN v_out;
END $$;
CREATE FUNCTION pg_temp.expect(p_label text, p_got text, p_want text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_got IS DISTINCT FROM p_want THEN RAISE EXCEPTION 'ÉCHEC : % (attendu %, obtenu %)', p_label, p_want, p_got; END IF;
  RAISE NOTICE 'OK : %', p_label;
END $$;

-- Le moteur (clé de service) écrit 7 suggestions : 5 seulement restent.
INSERT INTO public.need_suggestions (quest_id, label) SELECT 'f9e00000-0000-4000-8000-0000000000a1', 'Besoin ' || n FROM generate_series(1, 7) n;
SELECT pg_temp.expect('5 suggestions au plus par quête',
  (SELECT count(*)::text FROM public.need_suggestions WHERE quest_id = 'f9e00000-0000-4000-8000-0000000000a1' AND status = 'suggested'), '5');
SELECT pg_temp.expect('la responsable de la quête les voit dans Mon assistant',
  pg_temp.ask('f9e00000-0000-4000-8000-000000000001', $q$SELECT count(*)::text FROM public.my_need_suggestions()$q$), '5');
SELECT pg_temp.expect('un admin plateforme ne voit pas celles des quêtes qu''il ne mène pas',
  pg_temp.ask('f9e00000-0000-4000-8000-000000000002', $q$SELECT count(*)::text FROM public.my_need_suggestions()$q$), '0');
SELECT pg_temp.expect('elle ne peut pas signer l''arrêt au nom d''une autre',
  pg_temp.ask('f9e00000-0000-4000-8000-000000000001', $q$INSERT INTO public.need_suggestion_optouts (quest_id, decided_by) VALUES ('f9e00000-0000-4000-8000-0000000000a1', 'f9e00000-0000-4000-8000-000000000002') RETURNING 'ok'$q$), '42501');
SELECT pg_temp.expect('la responsable arrête les suggestions de sa quête',
  pg_temp.ask('f9e00000-0000-4000-8000-000000000001', $q$INSERT INTO public.need_suggestion_optouts (quest_id, decided_by) VALUES ('f9e00000-0000-4000-8000-0000000000a1', 'f9e00000-0000-4000-8000-000000000001') RETURNING 'ok'$q$), 'ok');
UPDATE public.need_suggestions SET status = 'dismissed' WHERE quest_id = 'f9e00000-0000-4000-8000-0000000000a1';
INSERT INTO public.need_suggestions (quest_id, label) VALUES ('f9e00000-0000-4000-8000-0000000000a1', 'Après l''arrêt');
SELECT pg_temp.expect('rien n''est plus suggéré sur une quête arrêtée',
  (SELECT count(*)::text FROM public.need_suggestions WHERE label = 'Après l''arrêt'), '0');
SELECT pg_temp.expect('« Proposer d''autres » lève l''arrêt',
  pg_temp.ask('f9e00000-0000-4000-8000-000000000001', $q$DELETE FROM public.need_suggestion_optouts WHERE quest_id = 'f9e00000-0000-4000-8000-0000000000a1' RETURNING 'ok'$q$), 'ok');

ROLLBACK;
