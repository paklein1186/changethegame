-- Nombre de membres d'une guilde, lisible sans compte (décision de PA, 2026-12-11).
-- guild_members reste fermé aux visiteurs : cette fonction ne rend qu'un nombre par guilde, jamais qui en fait partie.
-- Une guilde sur invitation garde son nombre pour elle, comme sa description (guildDescriptionIsPublic).
CREATE OR REPLACE FUNCTION public.guild_member_counts(p_guild_ids uuid[])
RETURNS TABLE (guild_id uuid, member_count integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT g.id, count(gm.id)::integer
  FROM public.guilds g
  LEFT JOIN public.guild_members gm ON gm.guild_id = g.id
  WHERE g.id = ANY (p_guild_ids)
    AND cardinality(p_guild_ids) <= 500
    AND NOT g.is_deleted
    AND NOT g.is_draft
    AND g.join_policy <> 'INVITE_ONLY'
  GROUP BY g.id;
$$;

REVOKE ALL ON FUNCTION public.guild_member_counts(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.guild_member_counts(uuid[]) TO anon, authenticated;
