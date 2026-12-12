-- Signaux de l'assistant et cas d'usage confirmés (20270115110000_profile_signals.sql). À lancer après use_case_scores.sql.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/profile_signals.sql
-- Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
INSERT INTO auth.users (id, email, aud, role) VALUES
  ('f9a00000-0000-4000-8000-000000000001', 's1@signaux.test', 'authenticated', 'authenticated'),
  ('f9a00000-0000-4000-8000-000000000002', 's2@signaux.test', 'authenticated', 'authenticated');
INSERT INTO public.profiles (user_id, name) VALUES
  ('f9a00000-0000-4000-8000-000000000001', 's1'), ('f9a00000-0000-4000-8000-000000000002', 's2')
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

-- Transmettre
SELECT pg_temp.expect('deux signaux gardés, deux refusés',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000001', $q$
    SELECT (r->>'saved') || '/' || jsonb_array_length(r->'refused') FROM (SELECT public.share_profile_signals('[
      {"type": "domaine_public", "source": "email", "value": "commune-test.be", "evidence": "domaine de l''e-mail"},
      {"type": "vocabulaire_reseau", "source": "conversation", "value": "anime 40 membres", "weight": 3},
      {"type": "type_inconnu", "source": "email", "value": "x"},
      {"type": "cv_ou_presentation", "source": "document", "value": "un texte beaucoup trop long pour un signal, un texte beaucoup trop long pour un signal, un texte beaucoup trop long pour un signal"}
    ]'::jsonb) AS r) x$q$), '2/2');
SELECT pg_temp.expect('le poids du catalogue ne monte pas',
  (SELECT weight::text FROM public.profile_signals WHERE user_id = 'f9a00000-0000-4000-8000-000000000001' AND signal_type = 'vocabulaire_reseau'), '2');
SELECT pg_temp.expect('visiteur : transmission refusée',
  pg_temp.ask(NULL, $q$SELECT public.share_profile_signals('[{"type": "domaine_public", "source": "email", "value": "a.be"}]'::jsonb)::text$q$), '42501');
SELECT pg_temp.expect('écriture directe refusée',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000001', $q$INSERT INTO public.profile_signals (user_id, signal_type, source, value, weight)
    VALUES ('f9a00000-0000-4000-8000-000000000001', 'domaine_fondation', 'email', 'f.org', 3) RETURNING 'fait'$q$), '42501');

-- Lire
SELECT pg_temp.expect('la personne lit ses signaux',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000001', $q$SELECT count(*)::text FROM public.profile_signals$q$), '2');
SELECT pg_temp.expect('un autre compte ne les voit pas',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000002', $q$SELECT count(*)::text FROM public.profile_signals WHERE user_id = 'f9a00000-0000-4000-8000-000000000001'$q$), '0');
SELECT pg_temp.expect('le signal compte dans le score',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000001', $q$SELECT score::text FROM public.use_case_scores() WHERE use_case = 'territoire'$q$), '3');

-- Confirmer
SELECT pg_temp.expect('trois cas refusés',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000001', $q$SELECT public.confirm_use_cases(ARRAY['territoire', 'reseau', 'lieu'])::text$q$), '22023');
SELECT pg_temp.expect('cas inconnu refusé',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000001', $q$SELECT public.confirm_use_cases(ARRAY['astronaute'])::text$q$), '22023');
SELECT pg_temp.expect('confirmation enregistrée',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000001', $q$SELECT public.confirm_use_cases(ARRAY['territoire'])::text$q$), '{territoire}');
SELECT pg_temp.expect('le cas confirmé est marqué',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000001', $q$SELECT confirmed::text FROM public.use_case_scores() WHERE use_case = 'territoire'$q$), 'true');
SELECT pg_temp.expect('son signal est gardé',
  (SELECT (confirmed_at IS NOT NULL)::text FROM public.profile_signals WHERE user_id = 'f9a00000-0000-4000-8000-000000000001' AND signal_type = 'domaine_public'), 'true');
SELECT pg_temp.expect('un autre compte ne lit pas les cas confirmés',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000002', $q$SELECT confirmed_use_cases::text FROM public.profiles WHERE user_id = 'f9a00000-0000-4000-8000-000000000001'$q$), '42501');

-- Expirer et effacer
UPDATE public.profile_signals SET expires_at = now() - interval '1 day'
WHERE user_id = 'f9a00000-0000-4000-8000-000000000001';
SELECT pg_temp.expect('la purge efface le signal expiré non confirmé', (public.purge_expired_profile_signals() >= 1)::text, 'true');
SELECT pg_temp.expect('le signal confirmé reste',
  (SELECT count(*)::text FROM public.profile_signals WHERE user_id = 'f9a00000-0000-4000-8000-000000000001'), '1');
SELECT pg_temp.expect('la personne efface son signal',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000001', $q$WITH d AS (DELETE FROM public.profile_signals RETURNING 1) SELECT count(*)::text FROM d$q$), '1');
SELECT pg_temp.expect('membre : la purge est réservée au serveur',
  pg_temp.ask('f9a00000-0000-4000-8000-000000000002', $q$SELECT public.purge_expired_profile_signals()::text$q$), '42501');

SELECT 'Tous les contrôles des signaux sont passés' AS resultat;
ROLLBACK;
