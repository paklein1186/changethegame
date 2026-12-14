-- Annule 20270118110000_unconfirmed_quest_links.sql : les liens eux-mêmes ne changent pas (aucune ligne n'a été
-- écrite) ; seuls la lecture des liens « non confirmés », quest_entity_links et le helper disparaissent, et
-- guild_network reprend sa version de 20270117235000_guild_network.sql.
-- L'écran lit quest_entity_links : republier le code d'avant en même temps.

-- Lecture des liens : version de 20270117235000_guild_network.sql.
DROP POLICY IF EXISTS "Guild entity links are readable" ON public.guild_entity_links;
CREATE POLICY "Guild entity links are readable" ON public.guild_entity_links FOR SELECT USING (
  (status = 'validated' AND (ends_at IS NULL OR ends_at > now())
    AND EXISTS (SELECT 1 FROM public.guilds g WHERE g.id = guild_id AND coalesce(g.is_deleted, false) = false)
    AND (quest_id IS NULL OR public.can_access_quest(quest_id)))
  OR (status = 'pending' AND quest_id IS NULL AND entity_type = 'COMPANY' AND (ends_at IS NULL OR ends_at > now())
    AND EXISTS (SELECT 1 FROM public.guilds g WHERE g.id = guild_id AND coalesce(g.is_deleted, false) = false)
    AND EXISTS (SELECT 1 FROM public.companies c WHERE c.id = entity_id AND c.awaiting_claim AND coalesce(c.is_deleted, false) = false))
  OR (quest_id IS NULL AND public.is_guild_admin(guild_id, auth.uid()))
  OR (quest_id IS NOT NULL AND public.is_quest_admin(quest_id, auth.uid()))
  OR public.is_my_entity(entity_type, entity_id)
);

DROP FUNCTION IF EXISTS public.quest_entity_links(uuid, text, uuid);

-- guild_network : version de 20270117235000_guild_network.sql.
CREATE OR REPLACE FUNCTION public.guild_network(_guild_id uuid)
RETURNS TABLE (section text, relation text, entity_type text, entity_id uuid, name text, logo_url text, kind text,
  awaiting_claim boolean, link_status text, quest_id uuid, quest_title text, via text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH links AS (
    SELECT l.guild_id, l.quest_id, l.entity_type, l.entity_id, l.link_type, l.status,
      CASE WHEN l.guild_id = _guild_id THEN 'guild' ELSE 'entity' END AS side
    FROM guild_entity_links l
    WHERE (l.guild_id = _guild_id OR (l.entity_type = 'GUILD' AND l.entity_id = _guild_id))
      AND (l.ends_at IS NULL OR l.ends_at > now())
      AND (l.status = 'validated'
           OR (l.status = 'pending' AND l.quest_id IS NULL AND l.guild_id = _guild_id AND l.entity_type = 'COMPANY'
               AND EXISTS (SELECT 1 FROM companies c WHERE c.id = l.entity_id AND c.awaiting_claim)))
  ),
  structures AS (
    SELECT
      CASE WHEN x.quest_id IS NOT NULL THEN 'partner'
           WHEN x.side = 'entity' THEN 'belongs_to'
           WHEN x.link_type = 'holder' THEN 'holder'
           WHEN x.link_type = 'territorial_support' THEN 'territorial'
           ELSE 'member' END AS section,
      x.link_type AS relation,
      CASE WHEN x.side = 'guild' THEN x.entity_type ELSE 'GUILD' END AS etype,
      CASE WHEN x.side = 'guild' THEN x.entity_id ELSE x.guild_id END AS eid,
      x.status, x.quest_id,
      CASE WHEN x.quest_id IS NULL THEN NULL WHEN x.side = 'guild' THEN 'own_quest' ELSE 'their_quest' END AS via
    FROM links x
    UNION ALL
    SELECT 'partner', 'partnership',
      CASE WHEN p.from_entity_type = 'GUILD' AND p.from_entity_id = _guild_id THEN p.to_entity_type ELSE p.from_entity_type END,
      CASE WHEN p.from_entity_type = 'GUILD' AND p.from_entity_id = _guild_id THEN p.to_entity_id ELSE p.from_entity_id END,
      'validated', NULL::uuid, NULL::text
    FROM partnerships p
    WHERE p.status = 'ACCEPTED'
      AND ((p.from_entity_type = 'GUILD' AND p.from_entity_id = _guild_id) OR (p.to_entity_type = 'GUILD' AND p.to_entity_id = _guild_id))
  )
  SELECT s.section, s.relation, s.etype, s.eid, n.name, n.logo_url, n.kind, n.awaiting_claim, s.status, s.quest_id, q.title, s.via
  FROM structures s
  JOIN LATERAL (
    SELECT g.name::text AS name, g.logo_url::text AS logo_url, g.type::text AS kind, false AS awaiting_claim
    FROM guilds g WHERE s.etype = 'GUILD' AND g.id = s.eid AND g.id <> _guild_id
      AND NOT coalesce(g.is_deleted, false) AND NOT coalesce(g.is_draft, false)
    UNION ALL
    SELECT c.name::text, c.logo_url::text, c.org_type::text, coalesce(c.awaiting_claim, false)
    FROM companies c WHERE s.etype = 'COMPANY' AND c.id = s.eid AND NOT coalesce(c.is_deleted, false)
    UNION ALL
    SELECT t.name::text, t.logo_url::text, NULL::text, false
    FROM territories t WHERE s.etype = 'TERRITORY' AND t.id = s.eid AND NOT coalesce(t.is_deleted, false)
  ) n ON true
  LEFT JOIN quests q ON q.id = s.quest_id AND NOT coalesce(q.is_deleted, false)
  WHERE s.quest_id IS NULL OR q.id IS NOT NULL

  UNION ALL
  SELECT 'person', coalesce(qp.access_level, lower(qp.role)), 'USER', qp.user_id, pp.name::text, pp.avatar_url::text,
    NULL::text, false, 'validated', q.id, q.title, 'own_quest'
  FROM quest_participants qp
  JOIN quests q ON q.id = qp.quest_id
  JOIN profiles_public pp ON pp.user_id = qp.user_id
  WHERE auth.uid() IS NOT NULL
    AND (q.guild_id = _guild_id OR EXISTS (
      SELECT 1 FROM quest_hosts h WHERE h.quest_id = q.id AND upper(h.entity_type) = 'GUILD' AND h.entity_id = _guild_id))
    AND NOT coalesce(q.is_deleted, false) AND NOT coalesce(q.is_draft, false)
    AND (qp.ends_at IS NULL OR qp.ends_at > now())
    AND coalesce(qp.access_level, '') <> 'suivi'
    AND upper(coalesce(qp.status, 'ACCEPTED')) NOT IN ('PENDING', 'INVITED', 'REQUESTED', 'DECLINED', 'REJECTED', 'LEFT', 'REMOVED')
    AND NOT EXISTS (SELECT 1 FROM guild_members gm WHERE gm.guild_id = _guild_id AND gm.user_id = qp.user_id)
$$;
REVOKE ALL ON FUNCTION public.guild_network(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.guild_network(uuid) TO anon, authenticated;

DROP FUNCTION IF EXISTS public.entity_awaiting_claim(text, uuid);

NOTIFY pgrst, 'reload schema';
