-- Liens de quête vers une fiche sans gestionnaire : « non confirmé » (décision de PA, 2026-12-14).
--
-- Un lien de quête (lieu concerné, partenaire, financeur, mécène) attend l'accord des responsables de l'entité nommée.
-- Quand cette entité n'a encore personne pour le donner (une organisation ajoutée par un réseau, une guilde importée
-- par un agent), le lien restait en attente pour toujours, et caché : l'entité disparaissait de la quête.
--
-- 1. entity_awaiting_claim(type, id) : « sans gestionnaire », la règle que l'écran applique déjà pour proposer de
--    revendiquer une fiche (CompanyClaimBanner, AutoGuildBanner) : une organisation marquée awaiting_claim, une guilde
--    importée par un agent (auto_created_by_agent_id) pas encore revendiquée (claimed_at vide). Supprimée : jamais.
-- 2. Un lien de quête en attente vers une telle fiche se lit comme un lien validé (avec le contenu de la quête,
--    can_access_quest), et l'écran le marque « non confirmé ». Mêmes colonnes ouvertes qu'avant : source_user_id,
--    source_plan_code et created_by restent fermés (droits par colonne). Tout autre lien en attente reste privé
--    (ses deux côtés seulement).
-- 3. quest_entity_links(quête | entité) : les liens d'une quête, ou les quêtes qui nomment une entité, avec leur état
--    (validated, unconfirmed, pending, suspended, ended), en une requête SECURITY INVOKER : chaque ligne passe les
--    règles de lecture de la personne.
-- 4. guild_network : les liens « non confirmés » des quêtes entrent dans le réseau, et tout lien en attente qu'il
--    renvoie (il ne renvoie que ceux-là) s'appelle « unconfirmed ».
-- Rien ne change pour décider : une fois la fiche revendiquée (decide_company_claim, decide_guild_claim), ses
-- gestionnaires sont is_my_entity ; home_pending_actions leur montre déjà ces liens (sorte link_entity, inchangée), et
-- ils les acceptent ou les refusent par decide_guild_link (accept, remove), depuis Réglages → Partenariats.
-- Annulation : supabase/rollbacks/20270118110000_unconfirmed_quest_links.sql

-- ---------------------------------------------------------------------------
-- 1. « Sans gestionnaire »
-- ---------------------------------------------------------------------------
-- SECURITY DEFINER : un booléen public (l'écran le montre à tous), lu même quand la règle de lecture d'une guilde
-- demanderait autre chose.
CREATE OR REPLACE FUNCTION public.entity_awaiting_claim(p_entity_type text, p_entity_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE upper(coalesce(p_entity_type, ''))
    WHEN 'COMPANY' THEN EXISTS (SELECT 1 FROM companies c WHERE c.id = p_entity_id
      AND coalesce(c.awaiting_claim, false) AND NOT coalesce(c.is_deleted, false))
    WHEN 'GUILD' THEN EXISTS (SELECT 1 FROM guilds g WHERE g.id = p_entity_id
      AND g.auto_created_by_agent_id IS NOT NULL AND g.claimed_at IS NULL AND NOT coalesce(g.is_deleted, false))
    ELSE false
  END
$$;
REVOKE ALL ON FUNCTION public.entity_awaiting_claim(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.entity_awaiting_claim(text, uuid) TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Lecture des liens
-- ---------------------------------------------------------------------------
-- Repris de 20270117235000_guild_network.sql, une clause en plus (la quatrième).
DROP POLICY IF EXISTS "Guild entity links are readable" ON public.guild_entity_links;
CREATE POLICY "Guild entity links are readable" ON public.guild_entity_links FOR SELECT USING (
  (status = 'validated' AND (ends_at IS NULL OR ends_at > now())
    AND EXISTS (SELECT 1 FROM public.guilds g WHERE g.id = guild_id AND coalesce(g.is_deleted, false) = false)
    AND (quest_id IS NULL OR public.can_access_quest(quest_id)))
  -- Ajoutée par le réseau, à confirmer par la structure, qui n'a encore personne pour le faire.
  OR (status = 'pending' AND quest_id IS NULL AND entity_type = 'COMPANY' AND (ends_at IS NULL OR ends_at > now())
    AND EXISTS (SELECT 1 FROM public.guilds g WHERE g.id = guild_id AND coalesce(g.is_deleted, false) = false)
    AND EXISTS (SELECT 1 FROM public.companies c WHERE c.id = entity_id AND c.awaiting_claim AND coalesce(c.is_deleted, false) = false))
  -- Proposé par la quête à une fiche sans gestionnaire : « non confirmé », lu comme un lien validé.
  OR (status = 'pending' AND quest_id IS NOT NULL AND requested_by = 'guild' AND (ends_at IS NULL OR ends_at > now())
    AND EXISTS (SELECT 1 FROM public.guilds g WHERE g.id = guild_id AND coalesce(g.is_deleted, false) = false)
    AND public.can_access_quest(quest_id)
    AND public.entity_awaiting_claim(entity_type, entity_id))
  OR (quest_id IS NULL AND public.is_guild_admin(guild_id, auth.uid()))
  OR (quest_id IS NOT NULL AND public.is_quest_admin(quest_id, auth.uid()))
  OR public.is_my_entity(entity_type, entity_id)
);

-- ---------------------------------------------------------------------------
-- 3. Les liens d'une quête, ou les quêtes qui nomment une entité, avec leur état
-- ---------------------------------------------------------------------------
-- state : validated · unconfirmed (en attente, l'entité n'a pas de gestionnaire) · pending (en attente de ses
-- gestionnaires : seuls les deux côtés le lisent) · suspended · ended (validé, date de fin passée).
-- quest_title est vide quand la personne ne lit pas la quête (un gestionnaire de l'entité nommée par une quête cachée).
CREATE OR REPLACE FUNCTION public.quest_entity_links(_quest_id uuid DEFAULT NULL, _entity_type text DEFAULT NULL, _entity_id uuid DEFAULT NULL)
RETURNS TABLE (link_id uuid, quest_id uuid, quest_title text, entity_type text, entity_id uuid, name text, logo_url text,
  link_type text, state text, requested_by text, created_at timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT l.id, l.quest_id, q.title::text, l.entity_type, l.entity_id, n.name, n.logo_url, l.link_type,
    CASE
      WHEN l.status = 'validated' AND l.ends_at IS NOT NULL AND l.ends_at <= now() THEN 'ended'
      WHEN l.status = 'pending' AND l.requested_by = 'guild' AND public.entity_awaiting_claim(l.entity_type, l.entity_id) THEN 'unconfirmed'
      ELSE l.status
    END,
    l.requested_by, l.created_at
  FROM guild_entity_links l
  LEFT JOIN quests q ON q.id = l.quest_id
  JOIN LATERAL (
    SELECT g.name::text AS name, g.logo_url::text AS logo_url
    FROM guilds g WHERE l.entity_type = 'GUILD' AND g.id = l.entity_id AND NOT coalesce(g.is_deleted, false)
    UNION ALL
    SELECT c.name::text, c.logo_url::text
    FROM companies c WHERE l.entity_type = 'COMPANY' AND c.id = l.entity_id AND NOT coalesce(c.is_deleted, false)
  ) n ON true
  WHERE l.quest_id IS NOT NULL
    AND (_quest_id IS NOT NULL OR _entity_id IS NOT NULL)
    AND (_quest_id IS NULL OR l.quest_id = _quest_id)
    AND (_entity_id IS NULL OR (l.entity_type = upper(coalesce(_entity_type, '')) AND l.entity_id = _entity_id))
    AND NOT coalesce(q.is_deleted, false)
  ORDER BY l.created_at
$$;
REVOKE ALL ON FUNCTION public.quest_entity_links(uuid, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.quest_entity_links(uuid, text, uuid) TO anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Le réseau d'une guilde, avec les liens « non confirmés » des quêtes
-- ---------------------------------------------------------------------------
-- Repris de 20270117235000_guild_network.sql : une clause en plus dans links, et link_status « unconfirmed » pour
-- les liens en attente (le réseau ne renvoie que ceux vers une fiche sans gestionnaire).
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
               AND EXISTS (SELECT 1 FROM companies c WHERE c.id = l.entity_id AND c.awaiting_claim))
           OR (l.status = 'pending' AND l.quest_id IS NOT NULL AND l.requested_by = 'guild'
               AND public.entity_awaiting_claim(l.entity_type, l.entity_id)))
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
      CASE WHEN x.status = 'pending' THEN 'unconfirmed' ELSE x.status END AS status, x.quest_id,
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
  -- Le lien d'une quête que la personne ne voit pas ne se montre pas.
  WHERE s.quest_id IS NULL OR q.id IS NOT NULL

  UNION ALL
  -- Les personnes engagées dans les quêtes de la guilde sans en être membres. quest_participants se lit avec le
  -- contenu de la quête (can_access_quest) : l'équipe d'une quête cachée reste cachée. Les « suivi » regardent la
  -- quête sans y être engagés ; un visiteur sans compte ne reçoit aucune personne.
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

NOTIFY pgrst, 'reload schema';
