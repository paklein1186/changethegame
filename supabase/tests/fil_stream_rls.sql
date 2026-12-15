-- Le Fil (20270118260000_fil_stream.sql) : une seule lecture SECURITY INVOKER. Une quête cachée, une guilde supprimée
-- et un commentaire qu'on ne peut pas lire n'apparaissent jamais ; une arrivée et l'abonnement qui la suit font une ligne.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/fil_stream_rls.sql
-- À lancer sur une base locale ou de préproduction. Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
-- Les arrivées dans une guilde donnent des XP à une personne connectée ; le test n'en a pas besoin (20270118210000).
SELECT set_config('ctg.company_to_guild', 'on', true);

-- 1 Alice, admin de la guilde et responsable des quêtes · 2 Bruno, équipe de la quête cachée · 3 Chloé, extérieure
-- 4 David, rejoint la guilde puis la suit · 5 Emma, abonnée d'Alice
INSERT INTO auth.users (id, email, aud, role)
SELECT ('f1100000-0000-4000-8000-00000000000' || n)::uuid, 'p' || n || '@fil.test', 'authenticated', 'authenticated' FROM generate_series(1, 5) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, (ARRAY['Alice','Bruno','Chloé','David','Emma'])[substr(u.email, 2, 1)::int]
FROM auth.users u WHERE u.email LIKE '%@fil.test'
ON CONFLICT (user_id) DO UPDATE SET name = EXCLUDED.name;

CREATE FUNCTION pg_temp.u(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('f1100000-0000-4000-8000-00000000000' || n)::uuid $$;
CREATE FUNCTION pg_temp.e(k text) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('f1100000-0000-4000-8000-0000000000' || k)::uuid $$;

-- a1 guilde vivante, a2 guilde supprimée, a3 lieu en brouillon
INSERT INTO public.guilds (id, name, created_by_user_id)
VALUES (pg_temp.e('a1'), 'Guilde du Fil', pg_temp.u(1));
INSERT INTO public.guilds (id, name, created_by_user_id, is_deleted)
VALUES (pg_temp.e('a2'), 'Guilde supprimée du Fil', pg_temp.u(1), true);
INSERT INTO public.guilds (id, name, created_by_user_id, is_draft, is_physical_place)
VALUES (pg_temp.e('a3'), 'Lieu en brouillon du Fil', pg_temp.u(1), true, true);
INSERT INTO public.guild_members (guild_id, user_id, role)
VALUES (pg_temp.e('a1'), pg_temp.u(1), 'ADMIN') ON CONFLICT DO NOTHING;

-- c1 quête publique, c2 quête réservée à l'équipe (Bruno en est)
INSERT INTO public.quests (id, title, created_by_user_id, guild_id, access_mode)
VALUES (pg_temp.e('c1'), 'Quête ouverte du Fil', pg_temp.u(1), pg_temp.e('a1'), 'public'),
  (pg_temp.e('c2'), 'Quête cachée du Fil', pg_temp.u(1), pg_temp.e('a1'), 'hidden');
INSERT INTO public.quest_participants (quest_id, user_id, role, access_level)
VALUES (pg_temp.e('c2'), pg_temp.u(2), 'COLLABORATOR', 'equipe')
ON CONFLICT DO NOTHING;

-- Commentaires (le déclencheur écrit comment_created dans activity_log) : un sur la quête ouverte, un sur la cachée.
INSERT INTO public.comments (id, author_id, target_type, target_id, content)
VALUES (pg_temp.e('d1'), pg_temp.u(2), 'QUEST', pg_temp.e('c1')::text, 'Commentaire visible du Fil'),
  (pg_temp.e('d2'), pg_temp.u(2), 'QUEST', pg_temp.e('c2')::text, 'Commentaire secret du Fil');

-- David rejoint la guilde puis la suit (déclencheurs guild_joined et followed) ; il s'abonne aussi à la guilde supprimée.
INSERT INTO public.guild_members (guild_id, user_id, role) VALUES (pg_temp.e('a1'), pg_temp.u(4), 'MEMBER');
INSERT INTO public.follows (follower_id, target_type, target_id)
VALUES (pg_temp.u(4), 'GUILD', pg_temp.e('a1')::text), (pg_temp.u(4), 'GUILD', pg_temp.e('a2')::text),
  (pg_temp.u(5), 'USER', pg_temp.u(1)::text);
-- Une vieille ligne d'activité dont l'extrait gardé dirait le titre de la quête cachée : le Fil ne lit pas cet extrait.
INSERT INTO public.activity_log (actor_user_id, action_type, target_type, target_id, target_name)
VALUES (pg_temp.u(2), 'quest_highlighted', 'quest', pg_temp.e('c2')::text, 'Quête cachée du Fil');
INSERT INTO public.highlighted_quests (quest_id, user_id) VALUES (pg_temp.e('c2'), pg_temp.u(2)) ON CONFLICT DO NOTHING;

-- n lit le Fil ; rend les lignes « sorte:action:titre ou cible » (et « extrait » d'une interaction) de ce test, triées.
CREATE FUNCTION pg_temp.fil(n int, p_scope text DEFAULT 'all', p_kinds text[] DEFAULT NULL) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  v_out text;
  -- Calculé avant de changer de rôle : les fonctions temporaires ne servent qu'au propriétaire de la session.
  v_people uuid[] := ARRAY(SELECT pg_temp.u(k) FROM generate_series(1, 5) k);
BEGIN
  IF n IS NOT NULL THEN
    PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', pg_temp.u(n)), true);
    SET LOCAL ROLE authenticated;
  ELSE
    PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
    SET LOCAL ROLE anon;
  END IF;
  SELECT coalesce(string_agg(s.line, ' | ' ORDER BY s.line), '')
  INTO v_out
  FROM (SELECT s.kind || ':' || coalesce(s.action, '') || ':' || coalesce(s.title, s.target_name, '')
          || CASE WHEN s.kind = 'interaction' AND s.excerpt IS NOT NULL THEN ' « ' || s.excerpt || ' »' ELSE '' END AS line,
          s.title, s.target_name, s.excerpt, s.place_name, s.actor_id
        FROM public.fil_stream(p_scope, p_kinds, 60) s) s
  WHERE concat_ws(' ', s.title, s.target_name, s.excerpt, s.place_name) LIKE '%du Fil%'
     OR s.actor_id = ANY (v_people);
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  RETURN v_out;
END $$;
CREATE FUNCTION pg_temp.expect(p_label text, p_got text, p_want text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_got IS DISTINCT FROM p_want THEN RAISE EXCEPTION 'ÉCHEC : % (attendu %, obtenu %)', p_label, p_want, p_got; END IF;
  RAISE NOTICE 'OK : %', p_label;
END $$;
CREATE FUNCTION pg_temp.has(p_label text, p_got text, p_part text, p_want boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF (position(p_part IN p_got) > 0) IS DISTINCT FROM p_want THEN
    RAISE EXCEPTION 'ÉCHEC : % (« % » % attendu dans %)', p_label, p_part, CASE WHEN p_want THEN 'était' ELSE 'n''était pas' END, p_got;
  END IF;
  RAISE NOTICE 'OK : %', p_label;
END $$;

-- Chloé, extérieure
SELECT pg_temp.has('la quête ouverte s''annonce', pg_temp.fil(3), 'new_quest::Quête ouverte du Fil', true);
SELECT pg_temp.has('la quête cachée ne s''annonce pas à une extérieure', pg_temp.fil(3), 'Quête cachée du Fil', false);
SELECT pg_temp.has('le commentaire sur la quête cachée n''apparaît pas', pg_temp.fil(3), 'Commentaire secret du Fil', false);
SELECT pg_temp.has('le commentaire sur la quête ouverte apparaît', pg_temp.fil(3),
  'interaction:comment_created:Quête ouverte du Fil « Commentaire visible du Fil »', true);
SELECT pg_temp.has('la guilde vivante est une nouvelle structure', pg_temp.fil(3), 'new_entity:guild:Guilde du Fil', true);
SELECT pg_temp.has('une guilde supprimée n''apparaît jamais', pg_temp.fil(3), 'Guilde supprimée du Fil', false);
SELECT pg_temp.has('un lieu en brouillon n''apparaît pas', pg_temp.fil(3), 'Lieu en brouillon du Fil', false);
-- Une seule ligne sur la guilde : l'arrivée de David (son abonnement s'efface derrière), et rien pour Alice, dont la
-- création est déjà « nouvelle guilde ».
SELECT pg_temp.expect('rejoindre puis suivre : une seule ligne, l''arrivée',
  (SELECT string_agg(part, ' | ') FROM unnest(string_to_array(pg_temp.fil(3), ' | ')) part
   WHERE part LIKE 'interaction:%:Guilde du Fil'),
  'interaction:guild_joined:Guilde du Fil');

-- Bruno, de l'équipe de la quête cachée : il la voit, et son commentaire.
SELECT pg_temp.has('l''équipe voit sa quête cachée', pg_temp.fil(2), 'new_quest::Quête cachée du Fil', true);
SELECT pg_temp.has('l''équipe voit le commentaire de la quête cachée', pg_temp.fil(2), 'Commentaire secret du Fil', true);
SELECT pg_temp.has('la mise en avant de la quête cachée se lit dans l''équipe', pg_temp.fil(2), 'interaction:quest_highlighted:Quête cachée du Fil', true);
SELECT pg_temp.has('la mise en avant ne se lit pas dehors', pg_temp.fil(3), 'quest_highlighted', false);

-- Emma suit Alice : « Mes suivis » montre ce qu'Alice a créé, pas ce que fait Bruno.
SELECT pg_temp.has('Mes suivis : la quête d''Alice', pg_temp.fil(5, 'following'), 'new_quest::Quête ouverte du Fil', true);
SELECT pg_temp.has('Mes suivis : la guilde d''Alice', pg_temp.fil(5, 'following'), 'new_entity:guild:Guilde du Fil', true);
SELECT pg_temp.has('Mes suivis : pas le commentaire de Bruno', pg_temp.fil(5, 'following'), 'comment_created', false);
SELECT pg_temp.has('Mes suivis : jamais la quête cachée', pg_temp.fil(5, 'following'), 'Quête cachée du Fil', false);
SELECT pg_temp.has('Mes suivis : pas ses propres abonnements', pg_temp.fil(5, 'following'), 'interaction:followed', false);

-- Filtre de sorte
SELECT pg_temp.has('Nouvelles quêtes seules : pas de structure', pg_temp.fil(3, 'all', ARRAY['quests']), 'new_entity', false);

-- Un visiteur sans compte : jamais la quête cachée, ni son commentaire, ni la guilde supprimée.
SELECT pg_temp.has('visiteur : jamais la quête cachée', pg_temp.fil(NULL), 'Quête cachée du Fil', false);
SELECT pg_temp.has('visiteur : jamais le commentaire secret', pg_temp.fil(NULL), 'Commentaire secret du Fil', false);
SELECT pg_temp.has('visiteur : jamais la guilde supprimée', pg_temp.fil(NULL), 'Guilde supprimée du Fil', false);

SELECT 'Tous les contrôles du Fil sont passés' AS resultat;
ROLLBACK;
