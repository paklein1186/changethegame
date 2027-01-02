-- Objets minimaux pour lancer natural_scans.sql sur une base vide (PGlite, Postgres local) ; inutile sur une vraie base.
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth; CREATE SCHEMA net; CREATE SCHEMA cron; CREATE SCHEMA vault;
GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT (nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'sub')::uuid $$;
CREATE TABLE auth.users (id uuid PRIMARY KEY, email text, aud text, role text);
CREATE TABLE vault.decrypted_secrets (name text, decrypted_secret text);
CREATE TABLE net.calls (url text);
CREATE FUNCTION net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds int) RETURNS bigint LANGUAGE sql AS $$ INSERT INTO net.calls VALUES (url) RETURNING 1::bigint $$;
CREATE FUNCTION cron.unschedule(text) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
CREATE FUNCTION cron.schedule(text, text, text) RETURNS bigint LANGUAGE sql AS $$ SELECT 1::bigint $$;
CREATE TYPE public.app_role AS ENUM ('admin', 'superadmin', 'user');
CREATE TABLE public.user_roles (user_id uuid, role public.app_role);
CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role) $$;
CREATE TYPE public.territory_level AS ENUM ('TOWN', 'LOCALITY', 'PROVINCE', 'REGION', 'NATIONAL');
CREATE TABLE public.territories (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, level public.territory_level NOT NULL DEFAULT 'TOWN',
  latitude double precision, longitude double precision, is_deleted boolean NOT NULL DEFAULT false, created_by_user_id uuid, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.territory_closure (ancestor_id uuid, descendant_id uuid, depth int);
CREATE TYPE public.natural_system_kingdom AS ENUM ('plants', 'ecosystem');
CREATE TYPE public.natural_system_type_v2 AS ENUM ('river_watershed', 'wetland_peatland', 'forest_woodland', 'grassland_meadow', 'mountain_slope', 'coastline_estuary', 'aquifer_spring', 'other');
CREATE TYPE public.ns_link_type AS ENUM ('user', 'entity', 'territory', 'quest');
CREATE TABLE public.natural_systems (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, kingdom public.natural_system_kingdom NOT NULL DEFAULT 'plants',
  system_type public.natural_system_type_v2 NOT NULL DEFAULT 'other', description text, source_url text, picture_url text, territory_id uuid,
  health_index int DEFAULT 50, resilience_index int DEFAULT 50, regenerative_potential int DEFAULT 50,
  is_deleted boolean NOT NULL DEFAULT false, created_by_user_id uuid, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.natural_system_links (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), natural_system_id uuid NOT NULL REFERENCES public.natural_systems(id),
  linked_type public.ns_link_type NOT NULL, linked_id uuid NOT NULL, linked_via text NOT NULL DEFAULT 'manual', created_at timestamptz DEFAULT now(), UNIQUE (natural_system_id, linked_type, linked_id));
ALTER TABLE public.natural_system_links ENABLE ROW LEVEL SECURITY;
CREATE POLICY "read" ON public.natural_system_links FOR SELECT USING (true);
GRANT SELECT, DELETE ON public.natural_system_links TO authenticated;
GRANT SELECT ON public.natural_system_links, public.natural_systems, public.territory_closure TO anon, authenticated;
CREATE FUNCTION public.propagate_ns_link_to_ancestors() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN
  INSERT INTO public.natural_system_links (natural_system_id, linked_type, linked_id, linked_via)
  SELECT NEW.natural_system_id, 'territory', tc.ancestor_id, 'territory_hierarchy' FROM public.territory_closure tc WHERE tc.descendant_id = NEW.linked_id AND tc.depth > 0
  ON CONFLICT DO NOTHING; RETURN NEW; END $$;
CREATE TRIGGER trg_propagate AFTER INSERT ON public.natural_system_links FOR EACH ROW WHEN (NEW.linked_type = 'territory') EXECUTE FUNCTION public.propagate_ns_link_to_ancestors();
INSERT INTO public.territories (name, latitude, longitude) VALUES ('Localité d''avant', 50, 4), ('Sans coordonnées', NULL, NULL);
INSERT INTO public.territories (name, level, latitude, longitude) VALUES ('Région d''avant', 'REGION', 50, 4);
