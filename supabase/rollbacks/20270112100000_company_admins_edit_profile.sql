-- Annule 20270112100000_company_admins_edit_profile.sql
DROP TRIGGER IF EXISTS guard_company_protected_columns ON public.companies;
DROP FUNCTION IF EXISTS public.guard_company_protected_columns();
DROP POLICY IF EXISTS "Company admins can update companies" ON public.companies;
