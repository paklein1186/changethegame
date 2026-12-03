-- Schéma minimal pour tester 20261214090000_guild_members_only_creation.sql. Usage (Postgres 16 vide) :
--   psql -v ON_ERROR_STOP=1 -f supabase/tests/guild_members_only_creation_stubs.sql \
--     -f supabase/migrations/20261214090000_guild_members_only_creation.sql -f supabase/tests/guild_members_only_creation.sql
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role BYPASSRLS; END IF;
END $$;
CREATE SCHEMA IF NOT EXISTS auth;
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.uid', true), '')::uuid $$;

CREATE TABLE public.guilds (id uuid PRIMARY KEY, created_by_user_id uuid, members_only_quests boolean DEFAULT false,
  members_only_events boolean DEFAULT false, members_only_voting boolean DEFAULT false,
  euro_membership_enabled boolean DEFAULT false, enable_membership boolean DEFAULT false);
CREATE TABLE public.guild_members (guild_id uuid, user_id uuid, role text);
CREATE TABLE public.user_guild_plans (guild_id uuid, user_id uuid, status text, current_period_end timestamptz, membership_expires_at timestamptz);
CREATE TABLE public.user_guild_memberships (guild_id uuid, user_id uuid, role text, status text, plan_code text, last_payment_at timestamptz,
  current_period_end timestamptz, membership_expires_at timestamptz);
CREATE TABLE public.quests (id serial PRIMARY KEY, title text, guild_id uuid, created_by_user_id uuid);
CREATE TABLE public.guild_events (id serial PRIMARY KEY, title text, guild_id uuid, created_by_user_id uuid);

CREATE FUNCTION public.is_guild_admin(_guild_id uuid, _user_id uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM guild_members WHERE guild_id = _guild_id AND user_id = _user_id AND role = 'ADMIN') $$;
CREATE FUNCTION public.is_platform_superadmin(_user_id uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
-- Copies de drizzle/migrations/0044 et 0047.
CREATE FUNCTION public.guild_plan_is_active(_status text, _end timestamptz) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT coalesce(_status, 'active') IN ('active', 'grace')
    AND (_end IS NULL OR _end + CASE WHEN _status = 'grace' THEN interval '7 days' ELSE interval '0' END > now()) $$;
CREATE FUNCTION public.guild_dues_in_order(_guild_id uuid, _user_id uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM user_guild_plans up WHERE up.guild_id = _guild_id AND up.user_id = _user_id
      AND public.guild_plan_is_active(up.status, coalesce(up.current_period_end, up.membership_expires_at)))
  OR EXISTS (SELECT 1 FROM user_guild_memberships m WHERE m.guild_id = _guild_id AND m.user_id = _user_id
      AND m.role = 'member' AND (m.plan_code IS NOT NULL OR m.last_payment_at IS NOT NULL)
      AND public.guild_plan_is_active(m.status, coalesce(m.current_period_end, m.membership_expires_at))) $$;
GRANT USAGE ON SCHEMA public, auth TO authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;
