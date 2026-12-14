-- Annule 20270116220000_demo_feve_without_admins.sql : les admins et superadmins redeviennent spectateurs démo.
CREATE OR REPLACE FUNCTION public.is_demo_feve_viewer()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT (select auth.uid()) IS NOT NULL AND (
    lower(coalesce((select auth.jwt()) ->> 'email', '')) LIKE 'demo+%@changethegame.xyz'
    OR (select public.has_role((select auth.uid()), 'admin'))
    OR (select public.has_role((select auth.uid()), 'superadmin'))
    OR EXISTS (
      SELECT 1 FROM public.feature_flags f
      JOIN public.profiles p ON p.user_id = (select auth.uid())
      WHERE f.key = 'demo_feve' AND f.enabled = true
        AND p.web_tags @> ARRAY['demo-feve']::text[]
    )
  );
$$;
REVOKE ALL ON FUNCTION public.is_demo_feve_viewer() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.is_demo_feve_viewer() TO anon, authenticated, service_role;
