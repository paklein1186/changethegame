-- Compteurs des territoires sur tout ce qu'ils contiennent (20270118090000_territory_activity_counts_subtree.sql).
--
--   province P ─ commune A, commune B
--   quête Q1 rattachée à A et à B      → P compte 1 quête (pas 2), A 1, B 1 ;
--   quête Q2 supprimée, rattachée à A  → jamais comptée ;
--   guilde G rattachée à A et à P      → P compte 1 entité, A 1, B 0.
--
-- Transaction annulée à la fin : rien n'est écrit.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/territory_activity_counts_subtree.sql

BEGIN;
SELECT set_config('request.jwt.claims', '{"sub":"e8000000-0000-4000-8000-000000000001"}', true);

INSERT INTO auth.users (id, email, aud, role) VALUES
  ('e8000000-0000-4000-8000-000000000001', 'lead@compteurs-territoires.test', 'authenticated', 'authenticated');
INSERT INTO public.profiles (user_id, name) VALUES ('e8000000-0000-4000-8000-000000000001', 'lead-compteurs')
ON CONFLICT DO NOTHING;

INSERT INTO public.territories (id, name, parent_id) VALUES
  ('e8000000-0000-4000-8000-0000000000c1', 'Province de test (compteurs)', NULL),
  ('e8000000-0000-4000-8000-0000000000c2', 'Commune A de test (compteurs)', 'e8000000-0000-4000-8000-0000000000c1'),
  ('e8000000-0000-4000-8000-0000000000c3', 'Commune B de test (compteurs)', 'e8000000-0000-4000-8000-0000000000c1');

INSERT INTO public.guilds (id, name, created_by_user_id) VALUES
  ('e8000000-0000-4000-8000-0000000000a1', 'Guilde de test (compteurs)', 'e8000000-0000-4000-8000-000000000001');
INSERT INTO public.guild_territories (guild_id, territory_id) VALUES
  ('e8000000-0000-4000-8000-0000000000a1', 'e8000000-0000-4000-8000-0000000000c2'),
  ('e8000000-0000-4000-8000-0000000000a1', 'e8000000-0000-4000-8000-0000000000c1');

INSERT INTO public.quests (id, title, created_by_user_id, is_deleted) VALUES
  ('e8000000-0000-4000-8000-0000000000b1', 'Quête de test (compteurs)', 'e8000000-0000-4000-8000-000000000001', false),
  ('e8000000-0000-4000-8000-0000000000b2', 'Quête supprimée (compteurs)', 'e8000000-0000-4000-8000-000000000001', true);
INSERT INTO public.quest_territories (quest_id, territory_id) VALUES
  ('e8000000-0000-4000-8000-0000000000b1', 'e8000000-0000-4000-8000-0000000000c2'),
  ('e8000000-0000-4000-8000-0000000000b1', 'e8000000-0000-4000-8000-0000000000c3'),
  ('e8000000-0000-4000-8000-0000000000b2', 'e8000000-0000-4000-8000-0000000000c2');

DO $$
DECLARE r record;
BEGIN
  SELECT * INTO r FROM public.territory_activity_counts() WHERE territory_id = 'e8000000-0000-4000-8000-0000000000c1';
  IF r.quests <> 1 THEN RAISE EXCEPTION 'Province : 1 quête attendue, % trouvée(s)', r.quests; END IF;
  IF r.entities <> 1 THEN RAISE EXCEPTION 'Province : 1 entité attendue, % trouvée(s)', r.entities; END IF;
  SELECT * INTO r FROM public.territory_activity_counts() WHERE territory_id = 'e8000000-0000-4000-8000-0000000000c2';
  IF r.quests <> 1 OR r.entities <> 1 THEN RAISE EXCEPTION 'Commune A : 1 quête et 1 entité attendues, % et %', r.quests, r.entities; END IF;
  SELECT * INTO r FROM public.territory_activity_counts() WHERE territory_id = 'e8000000-0000-4000-8000-0000000000c3';
  IF r.quests <> 1 OR r.entities <> 0 THEN RAISE EXCEPTION 'Commune B : 1 quête et 0 entité attendues, % et %', r.quests, r.entities; END IF;
  RAISE NOTICE 'Tous les contrôles des compteurs de territoires sont passés';
END $$;

ROLLBACK;
