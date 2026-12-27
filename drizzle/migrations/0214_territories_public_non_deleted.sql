-- Les pages de territoires restent publiques, mais une fiche supprimée ne doit
-- plus être lisible par tout le monde. Son créateur et les administrateurs la
-- gardent pour les écrans de gestion et de restauration.
DROP POLICY IF EXISTS "Territories are viewable by everyone" ON public.territories;

CREATE POLICY "Territories are viewable by everyone"
  ON public.territories
  FOR SELECT
  TO anon
  USING (is_deleted = false);

CREATE POLICY "Signed-in users read territories"
  ON public.territories
  FOR SELECT
  TO authenticated
  USING (
    is_deleted = false
    OR created_by_user_id = (select auth.uid())
    OR public.has_role((select auth.uid()), 'admin'::public.app_role)
    OR public.has_role((select auth.uid()), 'superadmin'::public.app_role)
  );

CREATE INDEX IF NOT EXISTS idx_territories_is_deleted
  ON public.territories (is_deleted);
CREATE INDEX IF NOT EXISTS idx_territories_created_by_user
  ON public.territories (created_by_user_id);
