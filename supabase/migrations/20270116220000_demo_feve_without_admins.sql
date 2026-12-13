-- Mode démo FEVE sans les admins (PA, 2026-12-13 : « désactiver le mode démo et enlever le bandeau »).
-- Jusqu'ici, tout admin ou superadmin était « spectateur démo » : il voyait le bandeau « Mode démo — données
-- fictives » et les fiches fictives de la démo mêlées aux vraies (guildes, quêtes, organisations, besoins,
-- opportunités, profils…). Seuls restent spectateurs les comptes démo (demo+…@changethegame.xyz) et les profils
-- marqués « demo-feve » quand le drapeau demo_feve est allumé ; rien n'est effacé, la démo reste montrable.
-- Annulation : supabase/rollbacks/20270116220000_demo_feve_without_admins.sql
CREATE OR REPLACE FUNCTION public.is_demo_feve_viewer()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT (select auth.uid()) IS NOT NULL AND (
    lower(coalesce((select auth.jwt()) ->> 'email', '')) LIKE 'demo+%@changethegame.xyz'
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
