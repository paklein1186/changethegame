-- Test de la migration 20261228090000_quest_meetings_territories_site_codes.sql.
--
-- Une quête réservée à l'équipe (hidden) a une réunion (occurrence, participant) et un territoire ; une quête
-- publique aussi ; une réunion de guilde sans quête reste lisible comme avant.
--   anonyme          : réunion et territoire de la quête publique, réunion de guilde ; rien de la quête cachée ;
--   équipe (lead)    : tout ;
--   codes de site    : un anonyme n'en lit plus aucun, leur propriétaire lit le sien.
--
-- Transaction annulée à la fin : rien n'est écrit. À lancer sur une base locale ou de préproduction à jour :
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/quest_meetings_territories_rls.sql

BEGIN;
SELECT set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000001"}', true);

INSERT INTO auth.users (id, email, aud, role) VALUES
  ('b1000000-0000-4000-8000-000000000001', 'test-lead@quest-meetings.test', 'authenticated', 'authenticated');
INSERT INTO public.profiles (user_id, name) VALUES ('b1000000-0000-4000-8000-000000000001', 'test-lead')
ON CONFLICT DO NOTHING;

INSERT INTO public.guilds (id, name, created_by_user_id)
VALUES ('b1000000-0000-4000-8000-0000000000a1', 'Guilde de test (réunions de quête)', 'b1000000-0000-4000-8000-000000000001');
INSERT INTO public.territories (id, name) VALUES ('b1000000-0000-4000-8000-0000000000c1', 'Territoire de test (réunions)');

INSERT INTO public.quests (id, title, created_by_user_id, guild_id, owner_type, owner_id, is_draft, access_mode) VALUES
  ('b1000000-0000-4000-8000-0000000000b1', 'Quête cachée de test', 'b1000000-0000-4000-8000-000000000001',
   'b1000000-0000-4000-8000-0000000000a1', 'GUILD', 'b1000000-0000-4000-8000-0000000000a1', false, 'hidden'),
  ('b1000000-0000-4000-8000-0000000000b2', 'Quête publique de test', 'b1000000-0000-4000-8000-000000000001',
   'b1000000-0000-4000-8000-0000000000a1', 'GUILD', 'b1000000-0000-4000-8000-0000000000a1', false, 'public');

INSERT INTO public.quest_territories (quest_id, territory_id) VALUES
  ('b1000000-0000-4000-8000-0000000000b1', 'b1000000-0000-4000-8000-0000000000c1'),
  ('b1000000-0000-4000-8000-0000000000b2', 'b1000000-0000-4000-8000-0000000000c1');

INSERT INTO public.rituals (id, guild_id, quest_id, title, created_by_user_id) VALUES
  ('b1000000-0000-4000-8000-0000000000d1', 'b1000000-0000-4000-8000-0000000000a1', 'b1000000-0000-4000-8000-0000000000b1', 'Réunion cachée', 'b1000000-0000-4000-8000-000000000001'),
  ('b1000000-0000-4000-8000-0000000000d2', 'b1000000-0000-4000-8000-0000000000a1', 'b1000000-0000-4000-8000-0000000000b2', 'Réunion publique', 'b1000000-0000-4000-8000-000000000001'),
  ('b1000000-0000-4000-8000-0000000000d3', 'b1000000-0000-4000-8000-0000000000a1', NULL, 'Réunion de guilde', 'b1000000-0000-4000-8000-000000000001');
INSERT INTO public.ritual_occurrences (id, ritual_id, scheduled_at) VALUES
  ('b1000000-0000-4000-8000-0000000000e1', 'b1000000-0000-4000-8000-0000000000d1', now()),
  ('b1000000-0000-4000-8000-0000000000e2', 'b1000000-0000-4000-8000-0000000000d2', now()),
  ('b1000000-0000-4000-8000-0000000000e3', 'b1000000-0000-4000-8000-0000000000d3', now());
INSERT INTO public.ritual_attendees (occurrence_id, user_id) VALUES
  ('b1000000-0000-4000-8000-0000000000e1', 'b1000000-0000-4000-8000-000000000001'),
  ('b1000000-0000-4000-8000-0000000000e2', 'b1000000-0000-4000-8000-000000000001');

INSERT INTO public.site_codes (code, owner_type, owner_id)
VALUES ('test-code-reunions', 'user', 'b1000000-0000-4000-8000-000000000001');

CREATE TEMP TABLE meetings_result (person text, rituals int, occurrences int, attendees int, territories int, codes int);
GRANT INSERT, SELECT ON meetings_result TO anon, authenticated;

SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true), set_config('request.jwt.claim.sub', '', true);
INSERT INTO meetings_result SELECT 'anonyme',
  (SELECT count(*) FROM public.rituals WHERE guild_id = 'b1000000-0000-4000-8000-0000000000a1'),
  (SELECT count(*) FROM public.ritual_occurrences WHERE id::text LIKE 'b1000000-%'),
  (SELECT count(*) FROM public.ritual_attendees WHERE user_id = 'b1000000-0000-4000-8000-000000000001'),
  (SELECT count(*) FROM public.quest_territories WHERE territory_id = 'b1000000-0000-4000-8000-0000000000c1'),
  (SELECT count(*) FROM public.site_codes WHERE code = 'test-code-reunions');
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000001","role":"authenticated"}', true),
       set_config('request.jwt.claim.sub', 'b1000000-0000-4000-8000-000000000001', true);
INSERT INTO meetings_result SELECT 'lead',
  (SELECT count(*) FROM public.rituals WHERE guild_id = 'b1000000-0000-4000-8000-0000000000a1'),
  (SELECT count(*) FROM public.ritual_occurrences WHERE id::text LIKE 'b1000000-%'),
  (SELECT count(*) FROM public.ritual_attendees WHERE user_id = 'b1000000-0000-4000-8000-000000000001'),
  (SELECT count(*) FROM public.quest_territories WHERE territory_id = 'b1000000-0000-4000-8000-0000000000c1'),
  (SELECT count(*) FROM public.site_codes WHERE code = 'test-code-reunions');
RESET ROLE;

DO $$
DECLARE r record;
  -- réunions, occurrences, participants, territoires, codes
  expected jsonb := '{"anonyme":[2,2,1,1,0],"lead":[3,3,2,2,1]}';
BEGIN
  FOR r IN SELECT * FROM meetings_result LOOP
    RAISE NOTICE '% : réunions %, occurrences %, participants %, territoires %, codes %',
      r.person, r.rituals, r.occurrences, r.attendees, r.territories, r.codes;
    IF jsonb_build_array(r.rituals, r.occurrences, r.attendees, r.territories, r.codes) <> expected->r.person THEN
      RAISE EXCEPTION 'ÉCHEC : % lit % (attendu %)', r.person,
        jsonb_build_array(r.rituals, r.occurrences, r.attendees, r.territories, r.codes), expected->r.person;
    END IF;
  END LOOP;
  IF (SELECT count(*) FROM meetings_result) <> 2 THEN RAISE EXCEPTION 'ÉCHEC : lectures manquantes'; END IF;
  RAISE NOTICE 'OK : réunions et territoires suivent leur quête ; codes de site réservés à leur propriétaire.';
END $$;

ROLLBACK;
