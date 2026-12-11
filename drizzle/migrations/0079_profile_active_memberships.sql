-- Profil → Entités : les guildes où une personne est adhérente à jour (décision de PA, 2026-12-04 : visible des
-- visiteurs connectés). Ne renvoie que la guilde et la date de fin : jamais le montant, la formule ni Stripe.
-- Même règle que guild_dues_in_order (formules actives, ou ancienne adhésion payée encore valable).
CREATE OR REPLACE FUNCTION public.profile_active_memberships(p_user_id uuid)
RETURNS TABLE (guild_id uuid, guild_name text, logo_url text, ends_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH active AS (
    SELECT up.guild_id, coalesce(up.current_period_end, up.membership_expires_at) AS end_at
    FROM user_guild_plans up
    WHERE up.user_id = p_user_id
      AND public.guild_plan_is_active(up.status, coalesce(up.current_period_end, up.membership_expires_at))
    UNION ALL
    SELECT m.guild_id, coalesce(m.current_period_end, m.membership_expires_at)
    FROM user_guild_memberships m
    WHERE m.user_id = p_user_id AND m.role = 'member' AND (m.plan_code IS NOT NULL OR m.last_payment_at IS NOT NULL)
      AND public.guild_plan_is_active(m.status, coalesce(m.current_period_end, m.membership_expires_at))
  )
  SELECT g.id, g.name, g.logo_url,
    CASE WHEN bool_or(a.end_at IS NULL) THEN NULL ELSE max(a.end_at) END
  FROM active a
  JOIN guilds g ON g.id = a.guild_id
  WHERE (SELECT auth.uid()) IS NOT NULL AND NOT g.is_deleted AND NOT g.is_draft
  GROUP BY g.id, g.name, g.logo_url
  ORDER BY g.name
$$;

REVOKE EXECUTE ON FUNCTION public.profile_active_memberships(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.profile_active_memberships(uuid) TO authenticated, service_role;
