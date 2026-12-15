-- Avis de performance relevés par Lovable après 20270119240000 (2026-12-15) ; aucun changement de droits.
-- 1. Les deux clés étrangères d'entity_subscriptions n'avaient pas d'index.
CREATE INDEX IF NOT EXISTS entity_subscriptions_created_by_user_id_idx ON public.entity_subscriptions (created_by_user_id);
CREATE INDEX IF NOT EXISTS entity_subscriptions_plan_id_idx ON public.entity_subscriptions (plan_id);

-- 2. auth.uid() était réévalué à chaque ligne : (SELECT auth.uid()) l'évalue une fois par requête. Mêmes conditions.
DROP POLICY IF EXISTS "Entity admins read their structure subscription" ON public.entity_subscriptions;
CREATE POLICY "Entity admins read their structure subscription" ON public.entity_subscriptions
  FOR SELECT TO authenticated
  USING (
    (entity_type = 'company' AND public.is_company_admin(entity_id, (SELECT auth.uid())))
    OR (entity_type = 'guild' AND public.is_guild_admin(entity_id, (SELECT auth.uid())))
    OR public.has_role((SELECT auth.uid()), 'admin') OR public.has_role((SELECT auth.uid()), 'superadmin')
  );

DROP POLICY IF EXISTS "Own plan extras" ON public.plan_extra_allowances;
CREATE POLICY "Own plan extras" ON public.plan_extra_allowances FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
