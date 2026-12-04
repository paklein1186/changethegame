-- Socle minimal pour tester guild_member_organisations hors Supabase (base vide).
DO $$ BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE service_role; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE TABLE public.guilds (id uuid PRIMARY KEY, name text NOT NULL, is_physical_place boolean NOT NULL DEFAULT false,
  is_deleted boolean DEFAULT false, logo_url text, banner_url text, description text, website_url text, linkedin_url text, instagram_url text);
CREATE TABLE public.companies (id uuid PRIMARY KEY, name text NOT NULL, is_deleted boolean DEFAULT false, logo_url text, banner_url text,
  description text, mission_statement text, website_url text, linkedin_url text, instagram_url text);
CREATE TABLE public.profiles (user_id uuid PRIMARY KEY, name text, avatar_url text, headline text, public_visibility text NOT NULL DEFAULT 'private');
CREATE TABLE public.territories (id uuid PRIMARY KEY, name text NOT NULL);
CREATE TABLE public.guild_territories (guild_id uuid, territory_id uuid, is_primary boolean DEFAULT false);
CREATE TABLE public.guild_affiliations (guild_id uuid, user_id uuid, entity_type text, entity_id uuid, role text,
  status text, ends_at timestamptz);
CREATE TABLE public.niveaux_test (guild_id uuid, user_id uuid, niveau int);
CREATE FUNCTION public.guild_member_level(g uuid, u uuid) RETURNS smallint LANGUAGE sql STABLE AS $$
  SELECT coalesce((SELECT niveau FROM niveaux_test WHERE guild_id = g AND user_id = u), 0)::smallint $$;
CREATE FUNCTION public.affiliation_category(g uuid, t text, e uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT jsonb_build_object('nom', 'Organisations', 'couleur', '#3a5a8c') $$;
