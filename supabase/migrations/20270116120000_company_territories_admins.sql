-- Les territoires d'une organisation étaient refusés à sa propriétaire : la règle de company_territories exigeait le
-- rôle exactement 'ADMIN', alors que la création d'une organisation (intégration par l'assistant, /initiative,
-- assistant de création) enregistre 'owner'. Validation d'un dossier « les deux » arrêtée le 2026-12-13 sur « new row
-- violates row-level security policy for table "company_territories" ». Même correction que company_topics
-- (20270115210000) : is_company_admin, qui ignore la casse et accepte ADMIN et OWNER. Les candidatures à une
-- organisation avaient la même règle : ses propriétaires ne les voyaient pas.
DROP POLICY IF EXISTS "Company admins can manage company territories" ON public.company_territories;
CREATE POLICY "Company admins can manage company territories" ON public.company_territories FOR ALL TO authenticated
  USING (public.is_company_admin(company_id, auth.uid()))
  WITH CHECK (public.is_company_admin(company_id, auth.uid()));

DROP POLICY IF EXISTS "Company admins can view company applications" ON public.company_applications;
CREATE POLICY "Company admins can view company applications" ON public.company_applications FOR SELECT TO authenticated
  USING (public.is_company_admin(company_id, auth.uid()));

DROP POLICY IF EXISTS "Company admins can update company applications" ON public.company_applications;
CREATE POLICY "Company admins can update company applications" ON public.company_applications FOR UPDATE TO authenticated
  USING (public.is_company_admin(company_id, auth.uid()));
