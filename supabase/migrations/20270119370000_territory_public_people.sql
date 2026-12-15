-- Page d'un territoire vue sans compte : ses stewards et son nombre de membres (retour de PA, 2026-12-15 : « on peut
-- afficher les entités pour des internautes ; à n'importe quelle interaction, on demande l'inscription »).
--
-- Un visiteur voyait « 0 membres » et « Ce territoire cherche son premier steward » alors que Joigny en a six :
-- trust_edges et user_territories ne se lisent pas sans compte, et c'est voulu (qui habite où, qui fait confiance à
-- qui). Deux lectures étroites, comme guild_member_counts pour les guildes :
-- - territory_public_stewards : les stewards actifs d'un territoire, nom et photo seulement (ce que le profil public
--   montre déjà), dix au plus ;
-- - territory_member_count : un nombre de personnes rattachées au territoire et à ce qu'il contient, jamais la liste.
-- Annulation : supabase/rollbacks/20270119370000_territory_public_people.sql

CREATE OR REPLACE FUNCTION public.territory_public_stewards(p_territory_id uuid)
RETURNS TABLE (user_id uuid, name text, avatar_url text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.user_id, p.name, p.avatar_url
  FROM trust_edges e JOIN profiles p ON p.user_id = e.from_node_id
  WHERE e.to_node_id = p_territory_id AND e.edge_type = 'stewardship' AND e.status = 'active'
    AND NOT coalesce(p.is_agent, false)
  ORDER BY e.created_at
  LIMIT 10
$$;
REVOKE ALL ON FUNCTION public.territory_public_stewards(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.territory_public_stewards(uuid) TO anon, authenticated, service_role;

-- p_territory_ids : le territoire et ce qu'il contient (getAllTerritoryIds), lisibles sans compte ; au plus 5 000.
CREATE OR REPLACE FUNCTION public.territory_member_count(p_territory_ids uuid[])
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT count(DISTINCT ut.user_id)::int FROM user_territories ut
  WHERE ut.territory_id = ANY (p_territory_ids[1:5000])
$$;
REVOKE ALL ON FUNCTION public.territory_member_count(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.territory_member_count(uuid[]) TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
