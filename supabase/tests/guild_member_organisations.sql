-- Organisations adhérentes d'une guilde (20261219090000_guild_member_organisations.sql).
-- Hors Supabase : base vide, puis
--   psql -v ON_ERROR_STOP=1 -f supabase/tests/guild_member_organisations_stubs.sql \
--        -f supabase/migrations/20261219090000_guild_member_organisations.sql -f supabase/tests/guild_member_organisations.sql
-- S'arrête sur « ÉCHEC … ».
-- Guilde a1. Organisations : c1 (2 personnes en règle : u1 profil public, u2 privé ; u3 observateur), c2 (badge en attente),
-- c3 (supprimée), c4 (adhérente dans une autre guilde). Guildes : b1 collectif adhérent (u1), b2 lieu adhérent (exclu).
INSERT INTO guilds (id, name, is_physical_place, description) VALUES
  ('00000000-0000-0000-0000-0000000000a1', 'Guilde', false, NULL), ('00000000-0000-0000-0000-0000000000a2', 'Autre', false, NULL),
  ('00000000-0000-0000-0000-0000000000b1', 'Collectif', false, 'Un collectif'), ('00000000-0000-0000-0000-0000000000b2', 'Lieu', true, NULL);
INSERT INTO companies (id, name, is_deleted, description, mission_statement, logo_url) VALUES
  ('00000000-0000-0000-0000-0000000000c1', 'Entreprise', false, 'Longue description', 'Notre mission', 'https://x/logo.png'),
  ('00000000-0000-0000-0000-0000000000c2', 'En attente', false, NULL, NULL, NULL),
  ('00000000-0000-0000-0000-0000000000c3', 'Supprimée', true, NULL, NULL, NULL),
  ('00000000-0000-0000-0000-0000000000c4', 'Ailleurs', false, NULL, NULL, NULL);
INSERT INTO profiles VALUES ('00000000-0000-0000-0000-000000000001', 'Alice', 'https://x/a.png', 'Coordinatrice', 'public'),
  ('00000000-0000-0000-0000-000000000002', 'Bruno', NULL, NULL, 'private'),
  ('00000000-0000-0000-0000-000000000003', 'Chloé', NULL, NULL, 'public');
INSERT INTO niveaux_test VALUES ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 2),
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000002', 2),
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000003', 1),
  ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-000000000003', 2);
INSERT INTO guild_affiliations VALUES
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'COMPANY', '00000000-0000-0000-0000-0000000000c1', 'membre', 'validated', NULL),
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'COMPANY', '00000000-0000-0000-0000-0000000000c1', 'referent', 'validated', NULL),
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000002', 'COMPANY', '00000000-0000-0000-0000-0000000000c1', 'membre', 'validated', now() + interval '1 year'),
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000003', 'COMPANY', '00000000-0000-0000-0000-0000000000c1', 'membre', 'validated', NULL),
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'COMPANY', '00000000-0000-0000-0000-0000000000c2', 'membre', 'pending', NULL),
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'COMPANY', '00000000-0000-0000-0000-0000000000c3', 'membre', 'validated', NULL),
  ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-000000000003', 'COMPANY', '00000000-0000-0000-0000-0000000000c4', 'membre', 'validated', NULL),
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'GUILD', '00000000-0000-0000-0000-0000000000b1', 'membre', 'validated', NULL),
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'GUILD', '00000000-0000-0000-0000-0000000000b2', 'membre', 'validated', NULL);

DO $$
DECLARE v text; d jsonb;
BEGIN
  SET LOCAL ROLE anon;
  SELECT string_agg(nom || ' · ' || entity_type || ' · ' || membres || ' · ' || coalesce(description, '-'), ' | ') INTO v
  FROM public.guild_member_organisations('00000000-0000-0000-0000-0000000000a1');
  d := public.guild_member_organisation('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c1');
  RESET ROLE;
  IF v IS DISTINCT FROM 'Collectif · GUILD · 1 · Un collectif | Entreprise · COMPANY · 2 · Notre mission' THEN
    RAISE EXCEPTION 'ÉCHEC liste : %', v; END IF;
  RAISE NOTICE 'OK : liste (ni lieu, ni badge en attente, ni fiche supprimée, ni autre guilde ; observateur non compté)';
  IF d->>'nom' <> 'Entreprise' OR d->>'logo_url' <> 'https://x/logo.png' OR d->>'description' <> 'Longue description'
     OR jsonb_array_length(d->'membres') <> 1 OR d->'membres'->0->>'nom' <> 'Alice' OR (d->>'autres_membres')::int <> 1 THEN
    RAISE EXCEPTION 'ÉCHEC détail : %', d; END IF;
  IF d::text LIKE '%Bruno%' OR d::text LIKE '%Chloé%' THEN RAISE EXCEPTION 'ÉCHEC : personne privée ou non en règle nommée'; END IF;
  RAISE NOTICE 'OK : détail (seul le profil public est nommé, l''autre compté)';
  SET LOCAL ROLE anon;
  d := public.guild_member_organisation('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c2');
  RESET ROLE;
  IF d IS NOT NULL THEN RAISE EXCEPTION 'ÉCHEC : organisation non adhérente renvoyée'; END IF;
  RAISE NOTICE 'OK : organisation non adhérente → null';
  BEGIN
    SET LOCAL ROLE anon;
    PERFORM public.guild_member_org_people('00000000-0000-0000-0000-0000000000a1');
    RAISE EXCEPTION 'ÉCHEC : fonction interne ouverte à anon';
  EXCEPTION WHEN insufficient_privilege THEN RESET ROLE; RAISE NOTICE 'OK : fonction interne fermée au public';
  END;
END $$;
