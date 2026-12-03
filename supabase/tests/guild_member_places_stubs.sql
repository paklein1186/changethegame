-- Socle minimal pour tester guild_member_places hors Supabase (base vide).
DO $$ BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE service_role; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE TABLE public.guilds (id uuid PRIMARY KEY, name text NOT NULL, is_physical_place boolean NOT NULL DEFAULT false);
CREATE TABLE public.territories (id uuid PRIMARY KEY, name text NOT NULL);
CREATE TABLE public.guild_territories (guild_id uuid, territory_id uuid, is_primary boolean DEFAULT false);
CREATE TABLE public.guild_affiliations (guild_id uuid, user_id uuid, entity_type text, entity_id uuid, role text,
  status text, ends_at timestamptz);
-- Niveau de guilde : lu dans une table de test (la vraie fonction est dans 20261128220000_guild_member_levels.sql).
CREATE TABLE public.niveaux_test (guild_id uuid, user_id uuid, niveau int);
CREATE FUNCTION public.guild_member_level(g uuid, u uuid) RETURNS smallint LANGUAGE sql STABLE AS $$
  SELECT coalesce((SELECT niveau FROM niveaux_test WHERE guild_id = g AND user_id = u), 0)::smallint $$;
CREATE FUNCTION public.affiliation_category(g uuid, t text, e uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT jsonb_build_object('nom', 'Lieux', 'couleur', '#3a7d44') $$;
