-- Ressources des quêtes (20270115130000_quest_resources.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/quest_resources.sql
-- Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
INSERT INTO auth.users (id, email, aud, role) VALUES
  ('f9c00000-0000-4000-8000-000000000001', 'lead@ressources.test', 'authenticated', 'authenticated'),
  ('f9c00000-0000-4000-8000-000000000002', 'membre@ressources.test', 'authenticated', 'authenticated'),
  ('f9c00000-0000-4000-8000-000000000003', 'passant@ressources.test', 'authenticated', 'authenticated');
INSERT INTO public.profiles (user_id, name) VALUES
  ('f9c00000-0000-4000-8000-000000000001', 'lead'), ('f9c00000-0000-4000-8000-000000000002', 'membre'),
  ('f9c00000-0000-4000-8000-000000000003', 'passant')
ON CONFLICT DO NOTHING;
INSERT INTO public.quests (id, title, created_by_user_id, access_mode, entry_mode)
VALUES ('f9c00000-0000-4000-8000-0000000000a1', 'Quête ressources', 'f9c00000-0000-4000-8000-000000000001', 'public', 'ouvert');
INSERT INTO public.capabilities (id, owner_type, owner_id, label, category, source, status, confidence)
VALUES ('f9c00000-0000-4000-8000-0000000000c1', 'profile', 'f9c00000-0000-4000-8000-000000000002', 'Animation de groupe', 'SKILLS', 'manual', 'confirmed', 0.7),
       ('f9c00000-0000-4000-8000-0000000000c3', 'profile', 'f9c00000-0000-4000-8000-000000000003', 'Comptabilité', 'SKILLS', 'manual', 'confirmed', 0.7);

CREATE FUNCTION pg_temp.ask(p_user text, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  IF p_user IS NULL THEN SET LOCAL ROLE anon;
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

-- Ressources du projet
SELECT pg_temp.expect('le responsable ajoute une ressource du projet',
  pg_temp.ask('f9c00000-0000-4000-8000-000000000001', $q$INSERT INTO public.quest_resources (quest_id, kind, title)
    VALUES ('f9c00000-0000-4000-8000-0000000000a1', 'lieu', 'Une grange de 200 m²') RETURNING 'ok'$q$), 'ok');
SELECT pg_temp.expect('un passant ne l''ajoute pas',
  pg_temp.ask('f9c00000-0000-4000-8000-000000000003', $q$INSERT INTO public.quest_resources (quest_id, kind, title)
    VALUES ('f9c00000-0000-4000-8000-0000000000a1', 'materiel', 'Tracteur') RETURNING 'ok'$q$), '42501');
SELECT pg_temp.expect('personne n''écrit au nom d''un autre',
  pg_temp.ask('f9c00000-0000-4000-8000-000000000001', $q$INSERT INTO public.quest_resources (quest_id, kind, title, offered_by, source)
    VALUES ('f9c00000-0000-4000-8000-0000000000a1', 'temps', 'Deux jours', 'f9c00000-0000-4000-8000-000000000002', 'adhesion') RETURNING 'ok'$q$), '42501');

-- Rejoindre puis proposer
SELECT pg_temp.expect('le formulaire montre le mode d''entrée',
  pg_temp.ask('f9c00000-0000-4000-8000-000000000002', $q$SELECT public.quest_join_form('f9c00000-0000-4000-8000-0000000000a1')->>'entry_mode'$q$), 'ouvert');
SELECT pg_temp.expect('proposer sans avoir rejoint est refusé',
  pg_temp.ask('f9c00000-0000-4000-8000-000000000002', $q$SELECT public.offer_quest_resources('f9c00000-0000-4000-8000-0000000000a1', '[{"kind": "temps", "title": "Un jour par mois"}]')::text$q$), '42501');
SELECT pg_temp.expect('rejoindre avec une intention',
  pg_temp.ask('f9c00000-0000-4000-8000-000000000002', $q$SELECT public.join_quest('f9c00000-0000-4000-8000-0000000000a1', NULL, 'Aider à animer les ateliers')->>'etat'$q$), 'membre');
SELECT pg_temp.expect('sa compétence et une ressource libre sont gardées, la compétence d''un autre refusée',
  pg_temp.ask('f9c00000-0000-4000-8000-000000000002', $q$SELECT (r->>'saved') || '/' || jsonb_array_length(r->'refused') FROM (SELECT public.offer_quest_resources('f9c00000-0000-4000-8000-0000000000a1', '[
      {"capability_id": "f9c00000-0000-4000-8000-0000000000c1"},
      {"kind": "materiel", "title": "Une remorque", "description": "disponible le week-end"},
      {"capability_id": "f9c00000-0000-4000-8000-0000000000c3"}
    ]'::jsonb) AS r) x$q$), '2/1');
SELECT pg_temp.expect('la compétence garde son libellé et son type',
  (SELECT kind || ':' || title FROM public.quest_resources WHERE capability_id = 'f9c00000-0000-4000-8000-0000000000c1'), 'competence:Animation de groupe');
SELECT pg_temp.expect('un doublon est ignoré',
  pg_temp.ask('f9c00000-0000-4000-8000-000000000002', $q$SELECT public.offer_quest_resources('f9c00000-0000-4000-8000-0000000000a1', '[{"kind": "materiel", "title": "une remorque"}]')->>'saved'$q$), '0');

-- Lire et retirer
SELECT pg_temp.expect('un visiteur d''une quête publique voit les ressources',
  pg_temp.ask(NULL, $q$SELECT count(*)::text FROM public.quest_resources WHERE quest_id = 'f9c00000-0000-4000-8000-0000000000a1'$q$), '3');
SELECT pg_temp.expect('un passant ne retire pas la proposition d''un autre',
  pg_temp.ask('f9c00000-0000-4000-8000-000000000003', $q$WITH d AS (DELETE FROM public.quest_resources WHERE offered_by = 'f9c00000-0000-4000-8000-000000000002' RETURNING 1) SELECT count(*)::text FROM d$q$), '0');
SELECT pg_temp.expect('la personne retire la sienne',
  pg_temp.ask('f9c00000-0000-4000-8000-000000000002', $q$WITH d AS (DELETE FROM public.quest_resources WHERE title = 'Une remorque' RETURNING 1) SELECT count(*)::text FROM d$q$), '1');
SELECT pg_temp.expect('personne ne modifie une ressource',
  pg_temp.ask('f9c00000-0000-4000-8000-000000000001', $q$UPDATE public.quest_resources SET title = 'x' RETURNING 'ok'$q$), '42501');

SELECT 'Tous les contrôles des ressources sont passés' AS resultat;
ROLLBACK;
