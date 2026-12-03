-- Test de 20261216090000_guild_admin_entities_private.sql. Usage (Postgres 16 vide) :
--   psql -v ON_ERROR_STOP=1 -f supabase/tests/guild_admin_entities_private.sql
-- Schéma minimal, migration, puis lectures en anonyme, membre, admin direct, admin par entité et super-admin.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated; END IF;
END $$;
CREATE SCHEMA IF NOT EXISTS auth;
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.uid', true), '')::uuid $$;
CREATE TABLE public.guild_members (guild_id uuid, user_id uuid, role text);
CREATE TABLE public.company_members (company_id uuid, user_id uuid, role text);
CREATE TABLE public.guild_admin_entities (id serial PRIMARY KEY, guild_id uuid, entity_type text, entity_id uuid, added_by uuid);
ALTER TABLE public.guild_admin_entities ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Guild admin entities are readable" ON public.guild_admin_entities FOR SELECT USING (true);
-- Copies de 20261127200000_quest_access.sql (simplifiées).
CREATE FUNCTION public.is_direct_guild_admin(_guild_id uuid, _user_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT EXISTS (SELECT 1 FROM public.guild_members WHERE guild_id = _guild_id AND user_id = _user_id AND role = 'ADMIN') $$;
CREATE FUNCTION public.is_company_admin(_company_id uuid, _user_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT EXISTS (SELECT 1 FROM public.company_members WHERE company_id = _company_id AND user_id = _user_id AND upper(role) IN ('ADMIN', 'OWNER')) $$;
CREATE FUNCTION public.is_guild_admin(_guild_id uuid, _user_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT public.is_direct_guild_admin(_guild_id, _user_id) OR EXISTS (SELECT 1 FROM public.guild_admin_entities e WHERE e.guild_id = _guild_id
    AND ((e.entity_type = 'GUILD' AND public.is_direct_guild_admin(e.entity_id, _user_id))
      OR (e.entity_type = 'COMPANY' AND public.is_company_admin(e.entity_id, _user_id)))) $$;
CREATE FUNCTION public.is_platform_superadmin(_user_id uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT _user_id = '00000000-0000-0000-0000-0000000000f9' $$;
GRANT USAGE ON SCHEMA public, auth TO anon, authenticated;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO anon, authenticated;

-- Guilde 01 administrée par l'organisation c1. b1 : admin direct ; b2 : admin de c1 ; b3 : simple membre ; f9 : super-admin.
INSERT INTO guild_members VALUES ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b1', 'ADMIN'),
  ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b3', 'MEMBER');
INSERT INTO company_members VALUES ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000b2', 'OWNER');
INSERT INTO guild_admin_entities (guild_id, entity_type, entity_id, added_by)
  VALUES ('00000000-0000-0000-0000-000000000001', 'COMPANY', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000b1');

\i supabase/migrations/20261216090000_guild_admin_entities_private.sql

CREATE FUNCTION pg_temp.seen(p_role text, p_uid text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE n int;
BEGIN
  PERFORM set_config('app.uid', coalesce(p_uid, ''), true);
  EXECUTE format('SET LOCAL ROLE %I', p_role);
  BEGIN SELECT count(*) INTO n FROM public.guild_admin_entities;
  EXCEPTION WHEN insufficient_privilege THEN RESET ROLE; RETURN 'refused'; END;
  RESET ROLE;
  RETURN n::text;
END $$;

DO $$
DECLARE bad int := 0; r text; c record;
BEGIN
  FOR c IN SELECT * FROM (VALUES
    ('anonyme', 'anon', NULL, 'refused'),
    ('connecté sans lien', 'authenticated', '00000000-0000-0000-0000-0000000000b9', '0'),
    ('membre de la guilde', 'authenticated', '00000000-0000-0000-0000-0000000000b3', '0'),
    ('admin direct', 'authenticated', '00000000-0000-0000-0000-0000000000b1', '1'),
    ('admin par entité', 'authenticated', '00000000-0000-0000-0000-0000000000b2', '1'),
    ('super-admin', 'authenticated', '00000000-0000-0000-0000-0000000000f9', '1')
  ) AS t(name, role, uid, want) LOOP
    r := pg_temp.seen(c.role, c.uid);
    IF r <> c.want THEN bad := bad + 1; RAISE WARNING 'ÉCHEC % : % au lieu de %', c.name, r, c.want; END IF;
  END LOOP;
  IF bad > 0 THEN RAISE EXCEPTION '% vérification(s) en échec', bad; END IF;
  RAISE NOTICE 'guild_admin_entities_private : toutes les vérifications passent';
END $$;
