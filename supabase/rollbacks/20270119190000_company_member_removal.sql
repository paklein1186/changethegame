-- Retour arrière de supabase/migrations/20270119190000_company_member_removal.sql.
-- Les admins d'une organisation ne retirent plus de membres ; les trois anciens déclencheurs de candidature reviennent
-- (avec leurs notifications en double de notify_join_request).
DROP TRIGGER IF EXISTS trg_guard_company_member_removal ON public.company_members;
DROP FUNCTION IF EXISTS public.guard_company_member_removal();
DROP POLICY IF EXISTS "Company admins remove members" ON public.company_members;

DROP TRIGGER IF EXISTS trg_notify_guild_application ON public.guild_applications;
CREATE TRIGGER trg_notify_guild_application AFTER INSERT ON public.guild_applications
  FOR EACH ROW EXECUTE FUNCTION public.notify_guild_application_submitted();
DROP TRIGGER IF EXISTS trg_notify_company_application ON public.company_applications;
CREATE TRIGGER trg_notify_company_application AFTER INSERT ON public.company_applications
  FOR EACH ROW EXECUTE FUNCTION public.notify_company_application_submitted();
DROP TRIGGER IF EXISTS trg_notify_pod_application ON public.pod_applications;
CREATE TRIGGER trg_notify_pod_application AFTER INSERT ON public.pod_applications
  FOR EACH ROW EXECUTE FUNCTION public.notify_pod_application_submitted();
