-- Opportunités d'une guilde que seuls ses admins voient : la capacité de la guilde qui répond au besoin n'est qu'une
-- suggestion (inferred, sans preuve publique), donc get_opportunities la cache aux visiteurs. Décision de PA
-- (2026-12-04) : ne rien ouvrir de plus, mais dire aux admins combien d'opportunités une confirmation montrerait.
-- Seuls les besoins déclarés comptent : un besoin détecté reste réservé au porteur du projet, même après confirmation.
CREATE OR REPLACE FUNCTION public.guild_capabilities_to_confirm(p_guild_id uuid)
RETURNS TABLE (capability_id uuid, opportunity_count integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT c.id, count(DISTINCT m.id)::integer
  FROM capabilities c
  JOIN opportunity_matches m ON m.capability_id = c.id
  JOIN opportunity_needs n ON n.id = m.need_id
  JOIN quests q ON q.id = m.quest_id
  WHERE public.is_guild_admin(p_guild_id, (SELECT auth.uid()))
    AND c.owner_type = 'guild' AND c.owner_id = p_guild_id
    AND c.status = 'inferred' AND NOT public.capability_has_public_evidence(c.evidence)
    AND n.kind = 'explicit'
    AND q.is_deleted = false AND coalesce(q.is_draft, false) = false
  GROUP BY c.id
$$;

REVOKE EXECUTE ON FUNCTION public.guild_capabilities_to_confirm(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.guild_capabilities_to_confirm(uuid) TO authenticated, service_role;
