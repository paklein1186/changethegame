-- Annule 20270113150000_platform_pending_actions.sql : plus de liste « À traiter » de la plateforme, et
-- can_decide_guild_claim revient au seul rôle « admin » (version du 2026-12-06).
DROP FUNCTION IF EXISTS public.platform_pending_actions();
CREATE OR REPLACE FUNCTION public.can_decide_guild_claim(p_guild_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND (public.has_role(auth.uid(), 'admin')
    OR EXISTS (SELECT 1 FROM guilds g WHERE g.id = p_guild_id AND public.can_manage_agent(g.auto_created_by_agent_id, auth.uid())))
$$;
