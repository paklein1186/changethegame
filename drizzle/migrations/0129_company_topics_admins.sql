-- Les thèmes d'une organisation étaient refusés à ses admins : les règles de company_topics comparaient le rôle
-- en minuscules ('admin', 'owner') alors que la plupart des écrans enregistrent 'ADMIN'. Elles passent par
-- is_company_admin, qui ignore la casse (et sert déjà aux autres écritures des organisations).
DROP POLICY IF EXISTS "Company admins can insert topics" ON public.company_topics;
CREATE POLICY "Company admins can insert topics" ON public.company_topics FOR INSERT TO authenticated
  WITH CHECK (public.is_company_admin(company_id, auth.uid()));

DROP POLICY IF EXISTS "Company admins can delete topics" ON public.company_topics;
CREATE POLICY "Company admins can delete topics" ON public.company_topics FOR DELETE TO authenticated
  USING (public.is_company_admin(company_id, auth.uid()));
