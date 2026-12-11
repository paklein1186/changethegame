-- Les administrateurs d'une organisation peuvent modifier sa fiche (décision de PA, 2026-12-11).
--
-- Le site montre les réglages d'une organisation à ses administrateurs (company_members ADMIN/OWNER), mais seule la
-- personne « contact » pouvait écrire : les autres enregistraient sans erreur et rien ne changeait, et leur assistant
-- IA ne pouvait pas tenir la fiche à jour par le MCP (update_entity).
--
-- Les politiques UPDATE ne choisissent pas les colonnes : sans garde, tout auteur d'une fiche pourrait aussi réécrire
-- ses soldes, son facteur de valeur, sa vérification, sa mise en avant ou son contact depuis le navigateur. Le
-- déclencheur réserve ces colonnes aux admins de la plateforme et aux fonctions du serveur (SECURITY DEFINER, clé
-- service), qui n'agissent pas sous le rôle authenticated.

DROP POLICY IF EXISTS "Company admins can update companies" ON public.companies;
CREATE POLICY "Company admins can update companies" ON public.companies
  FOR UPDATE TO authenticated
  USING (public.is_company_admin(id, auth.uid()))
  WITH CHECK (public.is_company_admin(id, auth.uid()));

CREATE OR REPLACE FUNCTION public.guard_company_protected_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon')
     AND NOT public.has_role(auth.uid(), 'admin'::app_role)
     AND (
       NEW.coins_balance IS DISTINCT FROM OLD.coins_balance
       OR NEW.credits_balance IS DISTINCT FROM OLD.credits_balance
       OR NEW.value_factor IS DISTINCT FROM OLD.value_factor
       OR NEW.is_verified IS DISTINCT FROM OLD.is_verified
       OR NEW.featured_order IS DISTINCT FROM OLD.featured_order
       OR NEW.contact_user_id IS DISTINCT FROM OLD.contact_user_id
     ) THEN
    RAISE EXCEPTION 'Les soldes, le facteur de valeur, la vérification, la mise en avant et le contact d''une organisation ne se modifient pas depuis le navigateur'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_company_protected_columns ON public.companies;
CREATE TRIGGER guard_company_protected_columns
  BEFORE UPDATE ON public.companies
  FOR EACH ROW EXECUTE FUNCTION public.guard_company_protected_columns();
