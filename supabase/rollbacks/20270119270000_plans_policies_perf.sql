-- Retour arrière de 20270119270000 : index retirés, règles remises comme dans 20270119240000.
DROP INDEX IF EXISTS public.entity_subscriptions_created_by_user_id_idx;
DROP INDEX IF EXISTS public.entity_subscriptions_plan_id_idx;
DROP POLICY IF EXISTS "Entity admins read their structure subscription" ON public.entity_subscriptions;
CREATE POLICY "Entity admins read their structure subscription" ON public.entity_subscriptions
  FOR SELECT TO authenticated
  USING (
    (entity_type = 'company' AND public.is_company_admin(entity_id, auth.uid()))
    OR (entity_type = 'guild' AND public.is_guild_admin(entity_id, auth.uid()))
    OR public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'superadmin')
  );
DROP POLICY IF EXISTS "Own plan extras" ON public.plan_extra_allowances;
CREATE POLICY "Own plan extras" ON public.plan_extra_allowances FOR SELECT TO authenticated USING (user_id = auth.uid());
