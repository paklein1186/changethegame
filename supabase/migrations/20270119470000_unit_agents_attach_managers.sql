-- Audit UX du 28/12 : les membres d'une guilde voient désormais ses agents (décision de PA). Or la règle d'ajout
-- d'origine (20260217002335) laissait n'importe quel compte rattacher n'importe quel agent à n'importe quel espace
-- (« enforced in app logic ») : un inconnu aurait pu glisser son agent dans la liste des membres d'une guilde.
-- Seuls ceux qui gèrent l'espace l'y rattachent désormais : admins de la guilde, responsables de la quête, hôtes du
-- pod, admins de l'organisation, stewards ou créateur du territoire, et les admins de la plateforme. Les
-- rattachements existants ne changent pas.
DROP POLICY IF EXISTS "Authenticated users can insert unit agents" ON public.unit_agents;
DROP POLICY IF EXISTS "Unit managers attach agents" ON public.unit_agents;
CREATE POLICY "Unit managers attach agents" ON public.unit_agents FOR INSERT TO authenticated
WITH CHECK (
  admitted_by_user_id = (SELECT auth.uid())
  AND (
    CASE lower(unit_type)
      WHEN 'guild' THEN public.is_guild_admin(unit_id, (SELECT auth.uid()))
      WHEN 'quest' THEN public.is_quest_admin(unit_id, (SELECT auth.uid()))
      WHEN 'pod' THEN public.is_pod_host(unit_id, (SELECT auth.uid()))
      WHEN 'company' THEN public.is_company_admin(unit_id, (SELECT auth.uid()))
      WHEN 'territory' THEN public.is_territory_steward(unit_id, (SELECT auth.uid()))
        OR EXISTS (SELECT 1 FROM public.territories t WHERE t.id = unit_id AND t.created_by_user_id = (SELECT auth.uid()))
      ELSE false
    END
    OR public.has_role((SELECT auth.uid()), 'admin'::public.app_role)
    OR public.has_role((SELECT auth.uid()), 'superadmin'::public.app_role)
  )
);
