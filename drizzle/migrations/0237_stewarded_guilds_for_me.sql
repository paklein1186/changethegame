-- Guildes tenues pour Pi : hors du profil de l'intendant, et leurs besoins lui sont proposés (décisions de PA, 2026-12-29).
--
-- PA a passé ses guildes à Pi (20270119590000 : il reste créateur en base et garde ses droits). Il demande :
--   1. qu'elles n'apparaissent plus dans les entités de son profil (pour personne, lui compris) : le profil lit
--      stewarded_guild_ids(personne), les guildes que cette personne tient pour Pi. Que la guilde est tenue pour Pi est
--      déjà public (guild_held_for_pi, bandeau de la page) ;
--   2. que leurs besoins soient rapprochés de ses compétences et lui soient proposés. Le 28/12, le choix inverse avait
--      été fait (« le moteur le compte toujours dans l'équipe ») ; il change :
--      - Explorer › Besoins « Pour moi » (explore_needs_before_demo_feve, explore_needs_filtered) écartait les besoins
--        des quêtes qu'on a créées (is_mine) : une quête d'une guilde qu'on tient pour Pi n'est plus « la mienne » ;
--      - les opportunités (get_opportunities_before_demo_feve) ne proposaient jamais une créatrice pour sa propre quête :
--        l'intendant d'une guilde tenue pour Pi peut l'être ;
--      - le moteur (opportunity-engine, à redéployer) ne compte plus l'intendant dans l'équipe de ces quêtes, et crée
--        donc les rapprochements avec ses compétences.
-- Les trois fonctions reprennent leur dernière version (570000, 640000, 20270118220000 ; identiques au journal de
-- Lovable 0225, 0232, 0176) avec ces seules lignes changées. Aucune table touchée.
-- Retour en arrière : supabase/rollbacks/20270119690000_stewarded_guilds_for_me.sql.

SET LOCAL lock_timeout = '5s';

-- Une guilde que cette personne tient pour Pi.
CREATE OR REPLACE FUNCTION public.guild_stewarded_by(p_guild_id uuid, p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p_guild_id IS NOT NULL AND p_user_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM guild_stewardships s WHERE s.guild_id = p_guild_id AND s.steward_user_id = p_user_id)
$$;
REVOKE ALL ON FUNCTION public.guild_stewarded_by(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.guild_stewarded_by(uuid, uuid) TO authenticated, service_role;

-- Les guildes qu'une personne tient pour Pi : son profil ne les montre pas.
CREATE OR REPLACE FUNCTION public.stewarded_guild_ids(p_user_id uuid)
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT s.guild_id FROM guild_stewardships s WHERE s.steward_user_id = p_user_id
$$;
REVOKE ALL ON FUNCTION public.stewarded_guild_ids(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.stewarded_guild_ids(uuid) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.explore_needs_before_demo_feve(
  p_scope text DEFAULT 'all',
  p_territory_id uuid DEFAULT NULL,
  p_category text DEFAULT NULL,
  p_query text DEFAULT NULL,
  p_limit integer DEFAULT 30,
  p_offset integer DEFAULT 0
)
RETURNS TABLE (
  need_id uuid, title text, description text, category text, status text, created_at timestamptz,
  quest_id uuid, quest_title text, quest_cover text, owner_id uuid, owner_name text, guild_id uuid, guild_name text, guild_logo text,
  territory_names text[], match_score numeric, match_label text, match_owner_type text, match_owner_name text,
  is_mine boolean, my_proposal_pending boolean, total_count bigint
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public SET work_mem = '32MB' AS $$
  WITH me AS (SELECT auth.uid() AS uid),
  my_guilds AS (SELECT gm.guild_id FROM public.guild_members gm, me WHERE gm.user_id = me.uid),
  -- Copie en mémoire (::text::vector) : le vecteur n'est plus relu dans le stockage TOAST à chaque comparaison.
  my_caps AS MATERIALIZED (
    SELECT c.label, c.owner_type, c.embedding::text::vector AS embedding,
           CASE c.owner_type WHEN 'guild' THEN (SELECT g.name FROM public.guilds g WHERE g.id = c.owner_id) END AS owner_name
    FROM public.capabilities c, me
    WHERE c.embedding IS NOT NULL AND c.status <> 'dismissed'
      AND ((c.owner_type = 'profile' AND c.owner_id = me.uid)
        OR (p_scope IN ('me_and_guilds', 'all') AND c.owner_type = 'guild' AND c.owner_id IN (SELECT guild_id FROM my_guilds)))
  ),
  area AS (
    SELECT tc.descendant_id AS territory_id FROM public.territory_closure tc WHERE tc.ancestor_id = p_territory_id
    UNION SELECT p_territory_id WHERE p_territory_id IS NOT NULL
  ),
  open_needs AS MATERIALIZED (
    SELECT qn.id, qn.title, qn.description, coalesce(qn.category, 'GENERAL') AS category, coalesce(qn.status, 'OPEN') AS status,
           qn.created_at, qn.quest_id
    FROM public.quest_needs qn
    WHERE upper(coalesce(qn.status, 'OPEN')) IN ('OPEN', 'ACTIVE', 'IN_PROGRESS')
      AND (p_category IS NULL OR coalesce(qn.category, 'GENERAL') = p_category)
  ),
  -- Une vérification d'accès par quête, après les filtres bon marché.
  visible_quests AS MATERIALIZED (
    SELECT v.* FROM (
      SELECT q.id, q.title, q.cover_image_url, q.created_by_user_id,
             coalesce(q.guild_id, (SELECT h.entity_id FROM public.quest_hosts h
                                    WHERE h.quest_id = q.id AND upper(h.entity_type::text) = 'GUILD' LIMIT 1)) AS guild_id
      FROM public.quests q
      WHERE q.id IN (SELECT o.quest_id FROM open_needs o)
        AND q.is_deleted = false AND coalesce(q.is_draft, false) = false
        AND q.status::text NOT IN ('COMPLETED', 'CANCELLED', 'DRAFT')
      OFFSET 0
    ) v
    WHERE public.can_access_quest(v.id)
  ),
  -- Une ligne par besoin visible ; le vecteur du besoin, copié en mémoire une fois, seulement si la personne a des compétences.
  placed AS MATERIALIZED (
    SELECT n.id, n.title, n.description, n.category, n.status, n.created_at, n.quest_id,
           vq.title AS quest_title, vq.cover_image_url, vq.created_by_user_id, vq.guild_id,
           CASE WHEN EXISTS (SELECT 1 FROM my_caps) THEN onn.embedding::text::vector END AS embedding
    FROM open_needs n
    JOIN visible_quests vq ON vq.id = n.quest_id
    LEFT JOIN public.opportunity_needs onn ON onn.source = 'quest_need' AND onn.source_id = n.id
    WHERE (p_query IS NULL OR btrim(p_query) = ''
           OR n.title ILIKE '%' || btrim(p_query) || '%' OR n.description ILIKE '%' || btrim(p_query) || '%'
           OR vq.title ILIKE '%' || btrim(p_query) || '%')
      AND (p_territory_id IS NULL
        OR EXISTS (SELECT 1 FROM public.quest_territories qt WHERE qt.quest_id = n.quest_id AND coalesce(qt.is_hidden, false) = false
                     AND qt.territory_id IN (SELECT territory_id FROM area))
        OR EXISTS (SELECT 1 FROM public.guild_territories gt WHERE gt.guild_id = vq.guild_id
                     AND gt.territory_id IN (SELECT territory_id FROM area)))
  ),
  scored AS (
    SELECT p.*, best.sim, best.label AS match_label, best.owner_type AS match_owner_type, best.owner_name AS match_owner_name,
           p.created_by_user_id = (SELECT uid FROM me)
             -- Guilde tenue pour Pi : ses quêtes ne sont plus « les miennes » pour l'intendant (PA, 2026-12-29).
             AND NOT public.guild_stewarded_by_me(p.guild_id) AS is_mine
    FROM placed p
    LEFT JOIN LATERAL (
      SELECT (1 - x.d)::numeric AS sim, x.label, x.owner_type, x.owner_name
      FROM (
        SELECT c.embedding <=> p.embedding AS d, c.label, c.owner_type, c.owner_name
        FROM my_caps c
        WHERE p.embedding IS NOT NULL
        ORDER BY 1
        LIMIT 1
      ) x
    ) best ON true
  ),
  kept AS (
    SELECT s.* FROM scored s
    WHERE p_scope = 'all' OR (coalesce(s.sim, 0) >= 0.36 AND NOT s.is_mine)
  ),
  -- La page seule (avec le total), avant d'aller chercher noms, logos, territoires et propositions.
  page AS MATERIALIZED (
    SELECT k.id, k.title, k.description, k.category, k.status, k.created_at, k.quest_id, k.quest_title, k.cover_image_url,
           k.created_by_user_id, k.guild_id, k.sim, k.match_label, k.match_owner_type, k.match_owner_name, k.is_mine,
           count(*) OVER () AS total
    FROM kept k
    -- Ceux qui correspondent d'abord (du plus proche au moins proche), puis les plus récents.
    ORDER BY coalesce(k.sim, 0) >= 0.36 DESC,
             CASE WHEN coalesce(k.sim, 0) >= 0.36 THEN k.sim END DESC NULLS LAST,
             k.created_at DESC
    LIMIT LEAST(GREATEST(p_limit, 1), 100) OFFSET GREATEST(p_offset, 0)
  )
  SELECT k.id, k.title, k.description, k.category, k.status, k.created_at,
         k.quest_id, k.quest_title, k.cover_image_url, k.created_by_user_id,
         (SELECT pr.name FROM public.profiles pr WHERE pr.user_id = k.created_by_user_id),
         k.guild_id,
         (SELECT g.name FROM public.guilds g WHERE g.id = k.guild_id),
         (SELECT g.logo_url FROM public.guilds g WHERE g.id = k.guild_id),
         -- Territoires de la quête, sinon ceux de sa guilde.
         coalesce(
           nullif(ARRAY(SELECT t.name FROM public.quest_territories qt JOIN public.territories t ON t.id = qt.territory_id
                        WHERE qt.quest_id = k.quest_id AND coalesce(qt.is_hidden, false) = false AND t.is_deleted = false
                        ORDER BY qt.is_primary DESC NULLS LAST, t.name LIMIT 3), '{}'),
           ARRAY(SELECT t.name FROM public.guild_territories gt JOIN public.territories t ON t.id = gt.territory_id
                 WHERE gt.guild_id = k.guild_id AND t.is_deleted = false
                 ORDER BY gt.is_primary DESC NULLS LAST, t.name LIMIT 3)),
         round(k.sim, 3), k.match_label, k.match_owner_type, k.match_owner_name, coalesce(k.is_mine, false),
         EXISTS (SELECT 1 FROM public.quest_proposals qp, me WHERE qp.need_id = k.id AND qp.proposer_id = me.uid::text
                   AND qp.proposer_type = 'USER' AND qp.status = 'PENDING'),
         k.total
  FROM page k
  ORDER BY coalesce(k.sim, 0) >= 0.36 DESC,
           CASE WHEN coalesce(k.sim, 0) >= 0.36 THEN k.sim END DESC NULLS LAST,
           k.created_at DESC;
$$;
REVOKE ALL ON FUNCTION public.explore_needs_before_demo_feve(text, uuid, text, text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.explore_needs_before_demo_feve(text, uuid, text, text, integer, integer) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.explore_needs_filtered(
  p_scope text DEFAULT 'all',
  p_territory_id uuid DEFAULT NULL,
  p_category text DEFAULT NULL,
  p_query text DEFAULT NULL,
  p_limit integer DEFAULT 30,
  p_offset integer DEFAULT 0,
  p_guild_id uuid DEFAULT NULL,
  p_topic_id uuid DEFAULT NULL,
  p_capability_id uuid DEFAULT NULL
)
RETURNS TABLE (
  need_id uuid, title text, description text, category text, status text, created_at timestamptz,
  quest_id uuid, quest_title text, quest_cover text, owner_id uuid, owner_name text, guild_id uuid, guild_name text, guild_logo text,
  territory_names text[], match_score numeric, match_label text, match_owner_type text, match_owner_name text,
  is_mine boolean, my_proposal_pending boolean, total_count bigint
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public SET work_mem = '32MB' AS $$
  WITH me AS (SELECT auth.uid() AS uid),
  my_guilds AS (SELECT gm.guild_id FROM public.guild_members gm, me WHERE gm.user_id = me.uid),
  -- Copie en mémoire (::text::vector) : le vecteur n'est plus relu dans le stockage TOAST à chaque comparaison.
  my_caps AS MATERIALIZED (
    SELECT c.label, c.owner_type, c.embedding::text::vector AS embedding,
           CASE c.owner_type WHEN 'guild' THEN (SELECT g.name FROM public.guilds g WHERE g.id = c.owner_id) END AS owner_name
    FROM public.capabilities c, me
    WHERE c.embedding IS NOT NULL AND c.status <> 'dismissed'
      -- Filtre « Compétence » : seulement celle-ci (elle doit rester à la personne ou à l'une de ses guildes).
      AND (p_capability_id IS NULL OR c.id = p_capability_id)
      AND ((c.owner_type = 'profile' AND c.owner_id = me.uid)
        OR (p_scope IN ('me_and_guilds', 'all') AND c.owner_type = 'guild' AND c.owner_id IN (SELECT guild_id FROM my_guilds)))
  ),
  area AS (
    SELECT tc.descendant_id AS territory_id FROM public.territory_closure tc WHERE tc.ancestor_id = p_territory_id
    UNION SELECT p_territory_id WHERE p_territory_id IS NOT NULL
  ),
  open_needs AS MATERIALIZED (
    SELECT qn.id, qn.title, qn.description, coalesce(qn.category, 'GENERAL') AS category, coalesce(qn.status, 'OPEN') AS status,
           qn.created_at, qn.quest_id
    FROM public.quest_needs qn
    WHERE upper(coalesce(qn.status, 'OPEN')) IN ('OPEN', 'ACTIVE', 'IN_PROGRESS')
      AND (p_category IS NULL OR coalesce(qn.category, 'GENERAL') = p_category)
      -- Démo FEVE : ce que les règles restrictives des tables cachent (la fonction lit avec les droits du propriétaire).
      AND public.demo_feve_row_visible('quest_needs', qn.id)
  ),
  -- Une vérification d'accès par quête, après les filtres bon marché.
  visible_quests AS MATERIALIZED (
    SELECT v.* FROM (
      SELECT q.id, q.title, q.cover_image_url, q.created_by_user_id,
             coalesce(q.guild_id, (SELECT h.entity_id FROM public.quest_hosts h
                                    WHERE h.quest_id = q.id AND upper(h.entity_type::text) = 'GUILD' LIMIT 1)) AS guild_id
      FROM public.quests q
      WHERE q.id IN (SELECT o.quest_id FROM open_needs o)
        AND q.is_deleted = false AND coalesce(q.is_draft, false) = false
        AND q.status::text NOT IN ('COMPLETED', 'CANCELLED', 'DRAFT')
        AND public.demo_feve_row_visible('quests', q.id)
        -- Filtre « Guilde » : quêtes de la guilde ou qu'elle co-porte.
        AND (p_guild_id IS NULL OR q.guild_id = p_guild_id
             OR EXISTS (SELECT 1 FROM public.quest_hosts h WHERE h.quest_id = q.id
                          AND upper(h.entity_type::text) = 'GUILD' AND h.entity_id = p_guild_id))
        -- Filtre « Thème » : un thème attaché à la quête.
        AND (p_topic_id IS NULL OR EXISTS (SELECT 1 FROM public.quest_topics qt WHERE qt.quest_id = q.id AND qt.topic_id = p_topic_id))
      OFFSET 0
    ) v
    WHERE public.can_access_quest(v.id)
  ),
  -- Une ligne par besoin visible ; le vecteur du besoin, copié en mémoire une fois, seulement si la personne a des compétences.
  placed AS MATERIALIZED (
    SELECT n.id, n.title, n.description, n.category, n.status, n.created_at, n.quest_id,
           vq.title AS quest_title, vq.cover_image_url, vq.created_by_user_id, vq.guild_id,
           CASE WHEN EXISTS (SELECT 1 FROM my_caps) THEN onn.embedding::text::vector END AS embedding
    FROM open_needs n
    JOIN visible_quests vq ON vq.id = n.quest_id
    LEFT JOIN public.opportunity_needs onn ON onn.source = 'quest_need' AND onn.source_id = n.id
    WHERE (p_query IS NULL OR btrim(p_query) = ''
           OR n.title ILIKE '%' || btrim(p_query) || '%' OR n.description ILIKE '%' || btrim(p_query) || '%'
           OR vq.title ILIKE '%' || btrim(p_query) || '%')
      AND (p_territory_id IS NULL
        OR EXISTS (SELECT 1 FROM public.quest_territories qt WHERE qt.quest_id = n.quest_id AND coalesce(qt.is_hidden, false) = false
                     AND qt.territory_id IN (SELECT territory_id FROM area))
        OR EXISTS (SELECT 1 FROM public.guild_territories gt WHERE gt.guild_id = vq.guild_id
                     AND gt.territory_id IN (SELECT territory_id FROM area)))
  ),
  scored AS (
    SELECT p.*, best.sim, best.label AS match_label, best.owner_type AS match_owner_type, best.owner_name AS match_owner_name,
           p.created_by_user_id = (SELECT uid FROM me)
             -- Guilde tenue pour Pi : ses quêtes ne sont plus « les miennes » pour l'intendant (PA, 2026-12-29).
             AND NOT public.guild_stewarded_by_me(p.guild_id) AS is_mine
    FROM placed p
    LEFT JOIN LATERAL (
      SELECT (1 - x.d)::numeric AS sim, x.label, x.owner_type, x.owner_name
      FROM (
        SELECT c.embedding <=> p.embedding AS d, c.label, c.owner_type, c.owner_name
        FROM my_caps c
        WHERE p.embedding IS NOT NULL
        ORDER BY 1
        LIMIT 1
      ) x
    ) best ON true
  ),
  kept AS (
    SELECT s.* FROM scored s
    WHERE (p_scope = 'all' OR (coalesce(s.sim, 0) >= 0.36 AND NOT s.is_mine))
      -- Filtre « Compétence » : seulement les besoins proches de cette compétence.
      AND (p_capability_id IS NULL OR coalesce(s.sim, 0) >= 0.36)
  ),
  -- La page seule (avec le total), avant d'aller chercher noms, logos, territoires et propositions.
  page AS MATERIALIZED (
    SELECT k.id, k.title, k.description, k.category, k.status, k.created_at, k.quest_id, k.quest_title, k.cover_image_url,
           k.created_by_user_id, k.guild_id, k.sim, k.match_label, k.match_owner_type, k.match_owner_name, k.is_mine,
           count(*) OVER () AS total
    FROM kept k
    -- Ceux qui correspondent d'abord (du plus proche au moins proche), puis les plus récents.
    ORDER BY coalesce(k.sim, 0) >= 0.36 DESC,
             CASE WHEN coalesce(k.sim, 0) >= 0.36 THEN k.sim END DESC NULLS LAST,
             k.created_at DESC
    LIMIT LEAST(GREATEST(p_limit, 1), 100) OFFSET GREATEST(p_offset, 0)
  )
  SELECT k.id, k.title, k.description, k.category, k.status, k.created_at,
         k.quest_id, k.quest_title, k.cover_image_url, k.created_by_user_id,
         (SELECT pr.name FROM public.profiles pr WHERE pr.user_id = k.created_by_user_id),
         k.guild_id,
         (SELECT g.name FROM public.guilds g WHERE g.id = k.guild_id),
         (SELECT g.logo_url FROM public.guilds g WHERE g.id = k.guild_id),
         -- Territoires de la quête, sinon ceux de sa guilde.
         coalesce(
           nullif(ARRAY(SELECT t.name FROM public.quest_territories qt JOIN public.territories t ON t.id = qt.territory_id
                        WHERE qt.quest_id = k.quest_id AND coalesce(qt.is_hidden, false) = false AND t.is_deleted = false
                        ORDER BY qt.is_primary DESC NULLS LAST, t.name LIMIT 3), '{}'),
           ARRAY(SELECT t.name FROM public.guild_territories gt JOIN public.territories t ON t.id = gt.territory_id
                 WHERE gt.guild_id = k.guild_id AND t.is_deleted = false
                 ORDER BY gt.is_primary DESC NULLS LAST, t.name LIMIT 3)),
         round(k.sim, 3), k.match_label, k.match_owner_type, k.match_owner_name, coalesce(k.is_mine, false),
         EXISTS (SELECT 1 FROM public.quest_proposals qp, me WHERE qp.need_id = k.id AND qp.proposer_id = me.uid::text
                   AND qp.proposer_type = 'USER' AND qp.status = 'PENDING'),
         k.total
  FROM page k
  ORDER BY coalesce(k.sim, 0) >= 0.36 DESC,
           CASE WHEN coalesce(k.sim, 0) >= 0.36 THEN k.sim END DESC NULLS LAST,
           k.created_at DESC;
$$;
REVOKE ALL ON FUNCTION public.explore_needs_filtered(text, uuid, text, text, integer, integer, uuid, uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.explore_needs_filtered(text, uuid, text, text, integer, integer, uuid, uuid, uuid) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_opportunities_before_demo_feve(p_scope text DEFAULT 'me'::text, p_guild_id uuid DEFAULT NULL::uuid, p_limit integer DEFAULT 60)
 RETURNS TABLE(match_id uuid, direction text, quest_id uuid, quest_title text, need_label text, need_kind text, need_category text, helper_type text, helper_id uuid, helper_name text, helper_avatar text, capability_id uuid, capability_label text, capability_status text, reason_fr text, reason_en text, score numeric, territory_ids uuid[], territory_names text[], topic_ids uuid[], my_verdict text, updated_at timestamp with time zone, capability_service_url text, capability_service_title text, request_sent boolean, can_mark_done boolean, done boolean, outcome_id uuid, trust_given boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH me AS (SELECT auth.uid() AS uid),
  my_guilds AS (SELECT gm.guild_id FROM public.guild_members gm, me WHERE gm.user_id = me.uid),
  my_companies AS (SELECT cm.company_id FROM public.company_members cm, me WHERE cm.user_id = me.uid),
  rows AS (
    SELECT m.id AS match_id, m.quest_id, q.title AS quest_title, q.public_visibility, q.guild_id AS quest_guild_id,
           q.created_by_user_id AS quest_owner,
           n.label AS need_label, n.kind AS need_kind, n.category AS need_category,
           c.id AS capability_id, c.owner_type AS helper_type, c.owner_id AS helper_id, c.label AS capability_label,
           c.status AS capability_status, public.capability_has_public_evidence(c.evidence) AS public_evidence,
           svc.url AS service_url, svc.title AS service_title,
           m.reason_fr, m.reason_en, m.score, m.updated_at,
           public.is_quest_holder(m.quest_id, (SELECT uid FROM me)) AS i_manage_quest,
           public.can_mark_opportunity_done(m.quest_id, (SELECT uid FROM me)) AS i_can_mark,
           oc.id AS outcome_id, coalesce(oc.trust_given, false) AS trust_given,
           (c.owner_type = 'profile' AND c.owner_id = (SELECT uid FROM me))
             OR (c.owner_type = 'guild' AND c.owner_id IN (SELECT guild_id FROM my_guilds))
             OR (c.owner_type = 'company' AND c.owner_id IN (SELECT company_id FROM my_companies)) AS i_am_helper
    FROM public.opportunity_matches m
    JOIN public.opportunity_needs n ON n.id = m.need_id
    JOIN public.capabilities c ON c.id = m.capability_id
    JOIN public.quests q ON q.id = m.quest_id
    LEFT JOIN LATERAL (
      SELECT e->>'url' AS url, s.title
      FROM jsonb_array_elements(c.evidence) e
      JOIN public.services s ON s.id::text = substring(e->>'url' from '^/services/([0-9a-fA-F-]{36})(?:\?sujet=[0-9a-fA-F-]{36})?$')
      WHERE e->>'kind' = 'service' AND s.is_deleted = false AND s.is_draft = false
        AND ((c.owner_type = 'profile' AND s.provider_user_id = c.owner_id)
          OR (c.owner_type = 'guild' AND (s.provider_guild_id = c.owner_id OR (upper(coalesce(s.owner_type::text, '')) = 'GUILD' AND s.owner_id::text = c.owner_id::text)))
          OR (c.owner_type = 'company' AND upper(coalesce(s.owner_type::text, '')) = 'COMPANY' AND s.owner_id::text = c.owner_id::text))
      LIMIT 1
    ) svc ON true
    LEFT JOIN LATERAL (
      SELECT o.id, o.trust_given FROM public.opportunity_outcomes o
      WHERE o.quest_id = m.quest_id AND lower(o.need_label) = lower(n.label)
        AND o.helper_type = c.owner_type AND o.helper_id = c.owner_id
      LIMIT 1
    ) oc ON true
    WHERE q.is_deleted = false AND coalesce(q.is_draft, false) = false AND c.status <> 'dismissed'
      AND public.can_access_quest(m.quest_id)
  ),
  visible AS (
    SELECT r.* FROM rows r, me
    WHERE me.uid IS NOT NULL
      -- Confirmées seules (PA, 2026-12-14) ; une compétence à confirmer n'est montrée qu'à sa titulaire, pour l'inviter à la confirmer.
      AND (r.capability_status = 'confirmed' OR r.i_am_helper)
      AND (r.need_kind = 'explicit' OR r.i_manage_quest OR r.i_am_helper)
      -- La créatrice d'une quête ne s'aide pas elle-même, sauf l'intendant d'une guilde tenue pour Pi (PA, 2026-12-29).
      AND NOT (r.helper_type = 'profile' AND r.helper_id = r.quest_owner
               AND NOT public.guild_stewarded_by(r.quest_guild_id, r.quest_owner))
  )
  SELECT v.match_id,
         CASE WHEN v.i_am_helper THEN 'you_can_help' WHEN v.i_manage_quest THEN 'help_for_you' ELSE 'platform' END,
         v.quest_id, v.quest_title, v.need_label, v.need_kind, v.need_category,
         v.helper_type, v.helper_id,
         CASE v.helper_type
           WHEN 'profile' THEN (SELECT p.name FROM public.profiles p WHERE p.user_id = v.helper_id)
           WHEN 'guild' THEN (SELECT g.name FROM public.guilds g WHERE g.id = v.helper_id)
           ELSE (SELECT co.name FROM public.companies co WHERE co.id = v.helper_id) END,
         CASE v.helper_type
           WHEN 'profile' THEN (SELECT p.avatar_url FROM public.profiles p WHERE p.user_id = v.helper_id)
           WHEN 'guild' THEN (SELECT g.logo_url FROM public.guilds g WHERE g.id = v.helper_id)
           ELSE (SELECT co.logo_url FROM public.companies co WHERE co.id = v.helper_id) END,
         v.capability_id, v.capability_label, v.capability_status, v.reason_fr, v.reason_en, v.score,
         ARRAY(SELECT qt.territory_id FROM public.quest_territories qt WHERE qt.quest_id = v.quest_id),
         ARRAY(SELECT t.name FROM public.quest_territories qt JOIN public.territories t ON t.id = qt.territory_id
               WHERE qt.quest_id = v.quest_id AND t.is_deleted = false ORDER BY qt.is_primary DESC NULLS LAST),
         ARRAY(SELECT tp.topic_id FROM public.quest_topics tp WHERE tp.quest_id = v.quest_id),
         (SELECT f.verdict FROM public.opportunity_feedback f, me WHERE f.match_id = v.match_id AND f.user_id = me.uid),
         v.updated_at,
         v.service_url,
         v.service_title,
         EXISTS (SELECT 1 FROM public.opportunity_requests rq, me WHERE rq.match_id = v.match_id AND rq.requester_id = me.uid),
         v.i_can_mark AND NOT (v.helper_type = 'profile' AND v.helper_id = (SELECT uid FROM me)),
         v.outcome_id IS NOT NULL,
         v.outcome_id,
         v.trust_given
  FROM visible v
  WHERE NOT EXISTS (SELECT 1 FROM public.opportunity_feedback f, me
                    WHERE f.match_id = v.match_id AND f.user_id = me.uid AND f.verdict = 'not_relevant')
    AND CASE
      -- Page d'une guilde : seulement les besoins de ses propres quêtes (portées ou co-portées), PA 2026-12-14.
      WHEN p_guild_id IS NOT NULL THEN
        v.quest_guild_id = p_guild_id
        OR EXISTS (SELECT 1 FROM public.quest_hosts h WHERE h.quest_id = v.quest_id AND upper(h.entity_type::text) = 'GUILD' AND h.entity_id = p_guild_id)
      WHEN p_scope = 'me' THEN v.i_am_helper OR v.i_manage_quest
      WHEN p_scope = 'guilds' THEN
        v.quest_guild_id IN (SELECT guild_id FROM my_guilds)
        OR (v.helper_type = 'guild' AND v.helper_id IN (SELECT guild_id FROM my_guilds))
      ELSE true
    END
  ORDER BY (v.i_am_helper OR v.i_manage_quest) DESC, (v.capability_status = 'confirmed') DESC, v.score DESC, v.updated_at DESC
  LIMIT LEAST(GREATEST(p_limit, 1), 200);
$function$;

REVOKE ALL ON FUNCTION public.get_opportunities_before_demo_feve(text, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_opportunities_before_demo_feve(text, uuid, integer) TO authenticated;

NOTIFY pgrst, 'reload schema';
