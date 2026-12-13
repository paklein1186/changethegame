-- Compétences proposées par l'assistant (20270115190000_assistant_skills.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/assistant_skills.sql
-- Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
INSERT INTO auth.users (id, email, aud, role) VALUES
  ('f9b00000-0000-4000-8000-000000000001', 'personne@competences.test', 'authenticated', 'authenticated'),
  ('f9b00000-0000-4000-8000-000000000002', 'autre@competences.test', 'authenticated', 'authenticated');
INSERT INTO public.profiles (user_id, name) VALUES
  ('f9b00000-0000-4000-8000-000000000001', 'personne'), ('f9b00000-0000-4000-8000-000000000002', 'autre')
ON CONFLICT DO NOTHING;
INSERT INTO public.capabilities (owner_type, owner_id, label, label_i18n, category, source, status) VALUES
  ('profile', 'f9b00000-0000-4000-8000-000000000001', 'Facilitation', '{"en": "Facilitation"}', 'SKILLS', 'manual', 'confirmed'),
  ('profile', 'f9b00000-0000-4000-8000-000000000001', 'Comptabilité', '{"en": "Accounting"}', 'SKILLS', 'inferred', 'dismissed');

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

SELECT pg_temp.expect('sans compte, rien n''est proposé',
  (SELECT CASE WHEN has_function_privilege('anon', 'public.propose_my_skills(jsonb, text)', 'EXECUTE') THEN 'ouvert' ELSE 'fermé' END), 'fermé');

SELECT pg_temp.expect('la personne propose ses compétences : une nouvelle est ajoutée',
  pg_temp.ask('f9b00000-0000-4000-8000-000000000001', $q$SELECT jsonb_array_length(public.propose_my_skills(
    '[{"label": "Permaculture", "label_en": "Permaculture design", "category": "skills", "description": "Conçoit des jardins nourriciers."},
      {"label": "facilitation"}, {"label": "Bookkeeping", "label_fr": "comptabilité"}, {"label": "x"}]'::jsonb, 'cv')->'added')::text$q$), '1');
SELECT pg_temp.expect('elle arrive à confirmer, avec l''origine assistant et une preuve sans extrait',
  (SELECT status || '/' || source || '/' || category || '/' || (evidence->0->>'kind') || '/' || coalesce(evidence->0->>'quote', 'sans extrait')
   FROM public.capabilities WHERE owner_id = 'f9b00000-0000-4000-8000-000000000001' AND label = 'Permaculture'),
  'inferred/assistant/SKILLS/cv/sans extrait');
SELECT pg_temp.expect('une compétence déjà confirmée n''est pas reproposée',
  (SELECT count(*)::text FROM public.capabilities WHERE owner_id = 'f9b00000-0000-4000-8000-000000000001' AND lower(label) = 'facilitation'), '1');
SELECT pg_temp.expect('une compétence retirée, reconnue par sa traduction, ne revient pas',
  pg_temp.ask('f9b00000-0000-4000-8000-000000000001', $q$SELECT public.propose_my_skills('[{"label": "Accounting"}]'::jsonb, 'linkedin')->'skipped'->0->>'reason'$q$), 'removed_before');
SELECT pg_temp.expect('la même proposition deux fois n''ajoute rien',
  pg_temp.ask('f9b00000-0000-4000-8000-000000000001', $q$SELECT public.propose_my_skills('[{"label": "Permaculture"}]'::jsonb, 'cv')->'skipped'->0->>'reason'$q$), 'already_to_confirm');

SELECT pg_temp.expect('seule la personne voit une compétence à confirmer',
  pg_temp.ask('f9b00000-0000-4000-8000-000000000002', $q$SELECT count(*)::text FROM public.capabilities WHERE owner_id = 'f9b00000-0000-4000-8000-000000000001' AND label = 'Permaculture'$q$), '0');
SELECT pg_temp.expect('elle apparaît dans « À traiter »',
  pg_temp.ask('f9b00000-0000-4000-8000-000000000001', $q$SELECT total::text FROM public.home_pending_actions() WHERE kind = 'skill_to_confirm'$q$), '1');

SELECT pg_temp.expect('une origine inconnue est refusée',
  pg_temp.ask('f9b00000-0000-4000-8000-000000000001', $q$SELECT public.propose_my_skills('[{"label": "Jardinage"}]'::jsonb, 'email')::text$q$), '22023');
SELECT pg_temp.expect('plus de 30 compétences d''un coup est refusé',
  pg_temp.ask('f9b00000-0000-4000-8000-000000000001', $q$SELECT public.propose_my_skills((SELECT jsonb_agg(jsonb_build_object('label', 'Compétence ' || g)) FROM generate_series(1, 31) g), 'cv')::text$q$), '22023');

-- Au plus 60 en attente
SELECT pg_temp.ask('f9b00000-0000-4000-8000-000000000001', $q$SELECT public.propose_my_skills((SELECT jsonb_agg(jsonb_build_object('label', 'Savoir ' || g)) FROM generate_series(1, 30) g), 'cv')::text$q$);
SELECT pg_temp.expect('au-delà de 60 compétences en attente, l''assistant attend que la personne confirme',
  pg_temp.ask('f9b00000-0000-4000-8000-000000000001', $q$SELECT (r->>'waiting_for_confirmation') || '/' || (r->'skipped'->-1->>'reason') FROM (SELECT public.propose_my_skills((SELECT jsonb_agg(jsonb_build_object('label', 'Métier ' || g)) FROM generate_series(1, 30) g), 'cv') AS r) x$q$),
  '60/too_many_waiting');

-- RETURNING est calculé avant les déclencheurs AFTER : on confirme, puis on vérifie à part.
SELECT pg_temp.expect('la personne confirme la compétence',
  pg_temp.ask('f9b00000-0000-4000-8000-000000000001', $q$UPDATE public.capabilities SET status = 'confirmed' WHERE owner_id = 'f9b00000-0000-4000-8000-000000000001' AND label = 'Permaculture' RETURNING 'ok'$q$), 'ok');
SELECT pg_temp.expect('confirmée, elle se réserve par l''échange découverte',
  (SELECT ((evidence->0->>'url') LIKE '/services/%?sujet=%')::text FROM public.capabilities WHERE owner_id = 'f9b00000-0000-4000-8000-000000000001' AND label = 'Permaculture'), 'true');

SELECT pg_temp.expect('le navigateur ne peut toujours ajouter que des compétences confirmées à la main',
  pg_temp.ask('f9b00000-0000-4000-8000-000000000001', $q$INSERT INTO public.capabilities (owner_type, owner_id, label, source, status) VALUES ('profile', 'f9b00000-0000-4000-8000-000000000001', 'Sans relecture', 'assistant', 'confirmed') RETURNING 'ok'$q$), '42501');

ROLLBACK;
