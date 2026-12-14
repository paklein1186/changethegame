-- Retour arrière de 20270116120000_company_territories_admins.sql : règles d'origine (rôle exactement 'ADMIN').
DROP POLICY IF EXISTS "Company admins can manage company territories" ON public.company_territories;
CREATE POLICY "Company admins can manage company territories" ON public.company_territories FOR ALL USING (
  EXISTS (SELECT 1 FROM public.company_members WHERE company_id = company_territories.company_id AND user_id = auth.uid() AND role = 'ADMIN')
);

DROP POLICY IF EXISTS "Company admins can view company applications" ON public.company_applications;
CREATE POLICY "Company admins can view company applications" ON public.company_applications FOR SELECT USING (
  EXISTS (SELECT 1 FROM public.company_members WHERE company_members.company_id = company_applications.company_id
    AND company_members.user_id = auth.uid() AND company_members.role = 'ADMIN')
);

DROP POLICY IF EXISTS "Company admins can update company applications" ON public.company_applications;
CREATE POLICY "Company admins can update company applications" ON public.company_applications FOR UPDATE USING (
  EXISTS (SELECT 1 FROM public.company_members WHERE company_members.company_id = company_applications.company_id
    AND company_members.user_id = auth.uid() AND company_members.role = 'ADMIN')
);
