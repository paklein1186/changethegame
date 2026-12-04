-- Les adhésions (user_guild_memberships) étaient lisibles par toute personne connectée, montants payés et identifiants
-- Stripe (client, abonnement) compris. Décision de PA (2026-12-04) : refermer. Lecture réservée à la personne, à qui
-- paie sa ligne (siège) et aux admins de la guilde ; les admins de la plateforme gardent leur politique.
-- Le seul écran qui lisait les lignes des autres (badge « Adhérent » des membres) passe par guild_adherent_ids,
-- qui ne renvoie que des identifiants.
DROP POLICY IF EXISTS "Signed-in users can read guild memberships" ON public.user_guild_memberships;
DROP POLICY IF EXISTS "Anyone can read guild memberships" ON public.user_guild_memberships;

DROP POLICY IF EXISTS "Users can read own membership" ON public.user_guild_memberships;
CREATE POLICY "Users can read own membership" ON public.user_guild_memberships
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Payers and guild admins read memberships" ON public.user_guild_memberships;
CREATE POLICY "Payers and guild admins read memberships" ON public.user_guild_memberships
  FOR SELECT TO authenticated
  USING (payer_user_id = (SELECT auth.uid()) OR public.is_guild_admin(guild_id, (SELECT auth.uid())));

-- Personnes dont l'adhésion est en cours dans une guilde (formule active ou ancienne adhésion encore valable).
CREATE OR REPLACE FUNCTION public.guild_adherent_ids(p_guild_id uuid)
RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT m.user_id FROM user_guild_memberships m
  WHERE (SELECT auth.uid()) IS NOT NULL AND m.guild_id = p_guild_id AND m.role = 'member'
    AND public.guild_plan_is_active(m.status, coalesce(m.current_period_end, m.membership_expires_at))
  UNION
  SELECT up.user_id FROM user_guild_plans up
  WHERE (SELECT auth.uid()) IS NOT NULL AND up.guild_id = p_guild_id
    AND public.guild_plan_is_active(up.status, coalesce(up.current_period_end, up.membership_expires_at))
$$;

REVOKE EXECUTE ON FUNCTION public.guild_adherent_ids(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.guild_adherent_ids(uuid) TO authenticated, service_role;
