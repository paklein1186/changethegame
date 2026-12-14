-- Les secteurs couverts par les membres d'une guilde, en nombre de personnes (PA, 2026-12-14 : « guilde en
-- chiffres ») : pour chaque secteur validé, combien de membres y ont au moins une compétence confirmée. Aucun nom,
-- aucune compétence : un visiteur voit ce dont le réseau est capable, pas qui. Une guilde sur invitation ne montre
-- rien à qui n'en est pas membre, comme guild_member_counts. SECURITY DEFINER parce que les compétences des
-- membres ne sont pas lisibles par les visiteurs ; la fonction ne rend que des totaux.
CREATE OR REPLACE FUNCTION public.guild_member_sectors(p_guild_id uuid)
RETURNS TABLE (topic_id uuid, people integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT c.sector_topic_id, count(DISTINCT gm.user_id)::integer
  FROM guilds g
  JOIN guild_members gm ON gm.guild_id = g.id
  JOIN capabilities c ON c.owner_type = 'profile' AND c.owner_id = gm.user_id
    AND c.status = 'confirmed' AND c.sector_confirmed AND c.sector_topic_id IS NOT NULL
    AND NOT coalesce(c.is_domain, false)
  WHERE g.id = p_guild_id
    AND NOT coalesce(g.is_deleted, false) AND NOT coalesce(g.is_draft, false)
    AND (g.join_policy <> 'INVITE_ONLY'
         OR EXISTS (SELECT 1 FROM guild_members me WHERE me.guild_id = g.id AND me.user_id = auth.uid()))
  GROUP BY c.sector_topic_id
  ORDER BY 2 DESC
$$;
REVOKE ALL ON FUNCTION public.guild_member_sectors(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.guild_member_sectors(uuid) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
