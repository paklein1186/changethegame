-- Annule 20270115210000_company_topics_admins.sql (rétablit la comparaison en minuscules d'origine).
DROP POLICY IF EXISTS "Company admins can insert topics" ON public.company_topics;
CREATE POLICY "Company admins can insert topics" ON public.company_topics FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM public.company_members WHERE company_members.company_id = company_topics.company_id
    AND company_members.user_id = auth.uid() AND company_members.role IN ('admin', 'owner')));
DROP POLICY IF EXISTS "Company admins can delete topics" ON public.company_topics;
CREATE POLICY "Company admins can delete topics" ON public.company_topics FOR DELETE
  USING (EXISTS (SELECT 1 FROM public.company_members WHERE company_members.company_id = company_topics.company_id
    AND company_members.user_id = auth.uid() AND company_members.role IN ('admin', 'owner')));
