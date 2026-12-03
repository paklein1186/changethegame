-- Lieux adhérents d'une guilde (20261214090000_guild_member_places.sql).
-- Hors Supabase : base vide, puis
--   psql -v ON_ERROR_STOP=1 -f supabase/tests/guild_member_places_stubs.sql \
--        -f supabase/migrations/20261214090000_guild_member_places.sql -f supabase/tests/guild_member_places.sql
-- S'arrête sur « ÉCHEC … ».
-- Guilde a1 ; lieux b1 (adhérent), b2 (membre seulement observateur), b3 (badge en attente), b4 (badge terminé),
-- b5 (adhérent mais pas un lieu), b6 (adhérent dans une autre guilde).
INSERT INTO guilds VALUES ('00000000-0000-0000-0000-0000000000a1', 'Guilde', false), ('00000000-0000-0000-0000-0000000000a2', 'Autre', false),
  ('00000000-0000-0000-0000-0000000000b1', 'Lieu adhérent', true), ('00000000-0000-0000-0000-0000000000b2', 'Lieu observateur', true),
  ('00000000-0000-0000-0000-0000000000b3', 'Lieu en attente', true), ('00000000-0000-0000-0000-0000000000b4', 'Lieu terminé', true),
  ('00000000-0000-0000-0000-0000000000b5', 'Collectif adhérent', false), ('00000000-0000-0000-0000-0000000000b6', 'Lieu ailleurs', true);
INSERT INTO territories VALUES ('00000000-0000-0000-0000-0000000000f1', 'Dinant');
INSERT INTO guild_territories VALUES ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000f1', true);
INSERT INTO niveaux_test VALUES ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 2),
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000002', 1),
  ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-000000000003', 2);
INSERT INTO guild_affiliations VALUES
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'GUILD', '00000000-0000-0000-0000-0000000000b1', 'membre', 'validated', NULL),
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'GUILD', '00000000-0000-0000-0000-0000000000b1', 'referent', 'validated', NULL),
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000002', 'GUILD', '00000000-0000-0000-0000-0000000000b2', 'membre', 'validated', NULL),
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'GUILD', '00000000-0000-0000-0000-0000000000b3', 'membre', 'pending', NULL),
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'GUILD', '00000000-0000-0000-0000-0000000000b4', 'membre', 'validated', now() - interval '1 day'),
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'GUILD', '00000000-0000-0000-0000-0000000000b5', 'membre', 'validated', NULL),
  ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-000000000003', 'GUILD', '00000000-0000-0000-0000-0000000000b6', 'membre', 'validated', NULL);

DO $$
DECLARE v text;
BEGIN
  SET LOCAL ROLE anon;
  SELECT string_agg(nom || ' · ' || coalesce(territoire->>'nom', '-') || ' · ' || (categorie->>'nom'), ' | ') INTO v
  FROM public.guild_member_places('00000000-0000-0000-0000-0000000000a1');
  RESET ROLE;
  IF v IS DISTINCT FROM 'Lieu adhérent · Dinant · Lieux' THEN RAISE EXCEPTION 'ÉCHEC lieux adhérents : %', v; END IF;
  RAISE NOTICE 'OK : seul le lieu adhérent, au badge confirmé et en cours, est renvoyé (lecture anonyme)';
END $$;
