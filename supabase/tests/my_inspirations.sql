-- « Inspirations » de la home (20270116200000_my_inspirations.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/my_inspirations.sql
-- Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
-- Les signaux du moteur (vecteurs) ne se fabriquent pas ici : ce test couvre les thèmes, les exclusions et la
-- visibilité, qui décident de ce qu'une personne peut voir.
BEGIN;
-- 1 la lectrice · 2 une autre porteuse
INSERT INTO auth.users (id, email, aud, role)
SELECT ('f7000000-0000-4000-8000-00000000000' || n)::uuid, 'p' || n || '@inspi.test', 'authenticated', 'authenticated' FROM generate_series(1, 2) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@inspi.test' ON CONFLICT DO NOTHING;
INSERT INTO public.topics (id, name, slug) VALUES
  ('f7000000-0000-4000-8000-0000000000e1', 'Thème inspi partagé', 'theme-inspi-partage'),
  ('f7000000-0000-4000-8000-0000000000e2', 'Thème inspi autre', 'theme-inspi-autre');
INSERT INTO public.user_topics (user_id, topic_id) VALUES ('f7000000-0000-4000-8000-000000000001', 'f7000000-0000-4000-8000-0000000000e1');

-- b1 public, même thème · b2 cachée, même thème · b3 publique, autre thème · b4 même thème mais suivie par la lectrice
-- b5 même thème mais close · g1 guilde ouverte, même thème · g2 guilde sur invitation, même thème
INSERT INTO public.quests (id, title, created_by_user_id, access_mode, description) VALUES
  ('f7000000-0000-4000-8000-0000000000b1', 'Inspi publique', 'f7000000-0000-4000-8000-000000000002', 'public', 'Une quête ouverte.'),
  ('f7000000-0000-4000-8000-0000000000b2', 'Inspi cachée', 'f7000000-0000-4000-8000-000000000002', 'hidden', NULL),
  ('f7000000-0000-4000-8000-0000000000b3', 'Inspi autre thème', 'f7000000-0000-4000-8000-000000000002', 'public', NULL),
  ('f7000000-0000-4000-8000-0000000000b4', 'Inspi déjà suivie', 'f7000000-0000-4000-8000-000000000002', 'public', NULL),
  ('f7000000-0000-4000-8000-0000000000b5', 'Inspi close', 'f7000000-0000-4000-8000-000000000002', 'public', NULL);
UPDATE public.quests SET closed_at = now() WHERE id = 'f7000000-0000-4000-8000-0000000000b5';
INSERT INTO public.quest_topics (quest_id, topic_id) VALUES
  ('f7000000-0000-4000-8000-0000000000b1', 'f7000000-0000-4000-8000-0000000000e1'),
  ('f7000000-0000-4000-8000-0000000000b2', 'f7000000-0000-4000-8000-0000000000e1'),
  ('f7000000-0000-4000-8000-0000000000b3', 'f7000000-0000-4000-8000-0000000000e2'),
  ('f7000000-0000-4000-8000-0000000000b4', 'f7000000-0000-4000-8000-0000000000e1'),
  ('f7000000-0000-4000-8000-0000000000b5', 'f7000000-0000-4000-8000-0000000000e1');
INSERT INTO public.follows (follower_id, target_type, target_id)
VALUES ('f7000000-0000-4000-8000-000000000001', 'QUEST', 'f7000000-0000-4000-8000-0000000000b4');
INSERT INTO public.guilds (id, name, created_by_user_id, is_draft, join_policy) VALUES
  ('f7000000-0000-4000-8000-0000000000a1', 'Guilde inspi ouverte', 'f7000000-0000-4000-8000-000000000002', false, 'OPEN'),
  ('f7000000-0000-4000-8000-0000000000a2', 'Guilde inspi sur invitation', 'f7000000-0000-4000-8000-000000000002', false, 'INVITE_ONLY');
INSERT INTO public.guild_topics (guild_id, topic_id) VALUES
  ('f7000000-0000-4000-8000-0000000000a1', 'f7000000-0000-4000-8000-0000000000e1'),
  ('f7000000-0000-4000-8000-0000000000a2', 'f7000000-0000-4000-8000-0000000000e1');

CREATE FUNCTION pg_temp.ask(n int, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', format('{"sub":"f7000000-0000-4000-8000-00000000000%s","role":"authenticated"}', n), true);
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

SELECT pg_temp.expect('la lectrice voit la quête publique et la guilde ouverte de son thème, rien d''autre',
  pg_temp.ask(1, $q$SELECT string_agg(name, ' | ' ORDER BY name) FROM my_inspirations() WHERE name LIKE '%nspi%'$q$),
  'Guilde inspi ouverte | Inspi publique');
SELECT pg_temp.expect('la raison donnée est le thème partagé',
  pg_temp.ask(1, $q$SELECT reasons::text FROM my_inspirations() WHERE id = 'f7000000-0000-4000-8000-0000000000b1'$q$),
  '{"themes": ["Thème inspi partagé"]}');
-- La lectrice rejoint la guilde ouverte.
INSERT INTO public.guild_members (guild_id, user_id, role)
VALUES ('f7000000-0000-4000-8000-0000000000a1', 'f7000000-0000-4000-8000-000000000001', 'MEMBER');
SELECT pg_temp.expect('une guilde rejointe n''inspire plus',
  pg_temp.ask(1, $q$SELECT string_agg(name, ' | ' ORDER BY name) FROM my_inspirations() WHERE name LIKE '%nspi%'$q$),
  'Inspi publique');
SELECT pg_temp.expect('ses propres quêtes n''inspirent pas leur porteuse',
  pg_temp.ask(2, $q$SELECT count(*)::text FROM my_inspirations() WHERE name LIKE 'Inspi%'$q$), '0');
SELECT pg_temp.expect('un visiteur sans compte n''y a pas accès',
  (SELECT has_function_privilege('anon', 'public.my_inspirations(integer)', 'EXECUTE')::text), 'false');
SELECT pg_temp.expect('ni aux signaux du moteur',
  (SELECT has_function_privilege('anon', 'public.inspiration_engine_signals()', 'EXECUTE')::text), 'false');

ROLLBACK;
