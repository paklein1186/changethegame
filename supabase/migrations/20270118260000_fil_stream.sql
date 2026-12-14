-- Le Fil refondu (PA, 2026-12-14) : un seul fil chronologique qui mêle publications et nouvelles de quête,
-- interactions des personnes (commentaires, votes, arrivées, abonnements, inscriptions…), nouvelles quêtes et
-- nouvelles structures (guildes, lieux, réseaux, organisations, pages importées comprises). Il remplace les trois
-- vues du Fil (Publications, Suivis, Activité), qui lisaient chacune leurs tables depuis le navigateur.
--
-- Une seule lecture, SECURITY INVOKER : les politiques de chaque table décident de ce que la personne voit.
--   * Une quête n'apparaît (nouvelle quête, interaction, commentaire) que si quest_access_level ne rend pas 'none' :
--     une quête cachée ne se montre qu'à son équipe.
--   * Une guilde supprimée ou en brouillon, une organisation supprimée, fusionnée ou transformée n'apparaît jamais.
--   * activity_log est lisible par toute personne connectée et garde un extrait (target_name) écrit au moment de
--     l'action : le Fil ne lit jamais cet extrait. Chaque interaction relit sa cible (et, pour un commentaire, le
--     commentaire lui-même) avec les droits de la personne ; ce qu'elle ne peut pas lire disparaît, et les noms
--     viennent des tables. Les arrivées et abonnements ne s'affichent que tant qu'ils sont vrais (membre, abonné).
--
-- Pas de redondance (« pas besoin de redondance », PA) :
--   * la publication d'un post n'est pas une interaction (le post est déjà dans le Fil) ;
--   * un abonnement à ce que la personne a rejoint (avant, ou dans l'heure qui suit) s'efface derrière l'arrivée ;
--   * la même action sur la même cible dans l'heure ne compte qu'une fois (la dernière), sauf les commentaires ;
--   * l'arrivée ou l'abonnement du créateur dans l'heure de la création s'efface derrière « nouvelle guilde » ou
--     « nouvelle quête » quand ces sortes sont demandées.
--
-- Portées : 'all' (partout) ou 'following' (personnes et entités suivies, ses guildes, organisations, pods et quêtes ;
-- ses propres actions n'y sont pas). Sortes (p_kinds) : 'posts' (publications et nouvelles de quête),
-- 'interactions', 'quests', 'entities'. Pagination par curseur (created_at, item_key).

CREATE OR REPLACE FUNCTION public.fil_uuid(p_value text)
RETURNS uuid LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE WHEN p_value ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN p_value::uuid END
$$;

-- Avant le curseur : plus ancien, ou même instant et clé plus petite (ordre binaire, le même qu'au tri final).
CREATE OR REPLACE FUNCTION public.fil_before(p_at timestamptz, p_key text, p_before timestamptz, p_before_key text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT p_before IS NULL OR p_at < p_before
    OR (p_at = p_before AND p_before_key IS NOT NULL AND p_key COLLATE "C" < p_before_key COLLATE "C")
$$;

-- Recherche : le texte de l'élément ou le nom de la personne qui agit.
CREATE OR REPLACE FUNCTION public.fil_search_ok(p_pattern text, p_actor uuid, p_text text)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT p_pattern IS NULL
    OR lower(coalesce(p_text, '')) LIKE p_pattern
    OR EXISTS (SELECT 1 FROM profiles pr WHERE pr.user_id = p_actor AND lower(coalesce(pr.name, '')) LIKE p_pattern)
$$;

-- Thématiques et territoires d'une entité (guilde, quête, organisation, personne, territoire).
CREATE OR REPLACE FUNCTION public.fil_entity_tagged(p_type text, p_id text, p_topics uuid[], p_territories uuid[])
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT
    (coalesce(cardinality(p_topics), 0) = 0 OR CASE upper(coalesce(p_type, ''))
      WHEN 'GUILD' THEN EXISTS (SELECT 1 FROM guild_topics x WHERE x.guild_id = public.fil_uuid(p_id) AND x.topic_id::text = ANY (p_topics::text[]))
      WHEN 'QUEST' THEN EXISTS (SELECT 1 FROM quest_topics x WHERE x.quest_id = public.fil_uuid(p_id) AND x.topic_id::text = ANY (p_topics::text[]))
      WHEN 'COMPANY' THEN EXISTS (SELECT 1 FROM company_topics x WHERE x.company_id = public.fil_uuid(p_id) AND x.topic_id::text = ANY (p_topics::text[]))
      WHEN 'USER' THEN EXISTS (SELECT 1 FROM user_topics x WHERE x.user_id = public.fil_uuid(p_id) AND x.topic_id::text = ANY (p_topics::text[]))
      ELSE false END)
    AND (coalesce(cardinality(p_territories), 0) = 0 OR CASE upper(coalesce(p_type, ''))
      WHEN 'GUILD' THEN EXISTS (SELECT 1 FROM guild_territories x WHERE x.guild_id = public.fil_uuid(p_id) AND x.territory_id::text = ANY (p_territories::text[]))
      WHEN 'QUEST' THEN EXISTS (SELECT 1 FROM quest_territories x WHERE x.quest_id = public.fil_uuid(p_id) AND x.territory_id::text = ANY (p_territories::text[]))
      WHEN 'COMPANY' THEN EXISTS (SELECT 1 FROM company_territories x WHERE x.company_id = public.fil_uuid(p_id) AND x.territory_id::text = ANY (p_territories::text[]))
      WHEN 'USER' THEN EXISTS (SELECT 1 FROM user_territories x WHERE x.user_id = public.fil_uuid(p_id) AND x.territory_id::text = ANY (p_territories::text[]))
      WHEN 'TERRITORY' THEN p_id = ANY (p_territories::text[])
      ELSE false END)
$$;

-- Où une publication a été écrite (le type de base : une discussion de guilde est la guilde), et son nom lisible.
CREATE OR REPLACE FUNCTION public.fil_place(p_type text, p_id text)
RETURNS TABLE (place_type text, place_id text, place_name text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH b AS (
    SELECT CASE WHEN upper(coalesce(p_type, '')) IN ('GUILD', 'GUILD_DISCUSSION', 'GUILD_EVENT') THEN 'GUILD'
                WHEN upper(coalesce(p_type, '')) IN ('QUEST', 'QUEST_DISCUSSION') THEN 'QUEST'
                ELSE upper(coalesce(p_type, '')) END AS t,
           public.fil_uuid(p_id) AS id
  )
  SELECT b.t, p_id, CASE b.t
      WHEN 'GUILD' THEN (SELECT g.name FROM guilds g WHERE g.id = b.id)
      WHEN 'QUEST' THEN (SELECT q.title FROM quests q WHERE q.id = b.id)
      WHEN 'COMPANY' THEN (SELECT c.name FROM companies c WHERE c.id = b.id)
      WHEN 'TERRITORY' THEN (SELECT t.name FROM territories t WHERE t.id = b.id)
      WHEN 'USER' THEN (SELECT pr.name FROM profiles pr WHERE pr.user_id = b.id)
    END
  FROM b
$$;

-- La cible d'une ligne d'activity_log, relue avec les droits de la personne ; aucune ligne si elle ne peut pas la lire,
-- si la cible a disparu ou si l'action n'est plus vraie (membre parti, abonnement retiré, commentaire effacé).
CREATE OR REPLACE FUNCTION public.fil_activity_target(p_action text, p_type text, p_id text, p_meta jsonb, p_actor uuid)
RETURNS TABLE (target_type text, target_id text, target_name text, parent_id text, excerpt text,
               place_type text, place_id text, place_name text)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public AS $$
DECLARE
  v_type text := lower(coalesce(p_type, ''));
  v_id uuid := public.fil_uuid(p_id);
  v_excerpt text;
BEGIN
  IF v_id IS NULL THEN RETURN; END IF;

  IF p_action = 'comment_created' THEN
    SELECT left(c.content, 200) INTO v_excerpt FROM comments c
    WHERE c.id = public.fil_uuid(p_meta->>'comment_id') AND NOT coalesce(c.is_deleted, false) AND c.deleted_at IS NULL;
    IF NOT FOUND THEN RETURN; END IF;
  ELSIF p_action = 'guild_joined' THEN
    IF NOT EXISTS (SELECT 1 FROM guild_members m WHERE m.guild_id = v_id AND m.user_id = p_actor) THEN RETURN; END IF;
  ELSIF p_action = 'company_joined' THEN
    IF NOT EXISTS (SELECT 1 FROM company_members m WHERE m.company_id = v_id AND m.user_id = p_actor) THEN RETURN; END IF;
  ELSIF p_action = 'pod_joined' THEN
    IF NOT EXISTS (SELECT 1 FROM pod_members m WHERE m.pod_id = v_id AND m.user_id = p_actor) THEN RETURN; END IF;
  ELSIF p_action = 'quest_joined' THEN
    -- Les participants d'une quête ne se lisent qu'avec son accès complet (ou pour soi).
    IF NOT EXISTS (SELECT 1 FROM quest_participants m WHERE m.quest_id = v_id AND m.user_id = p_actor
                   AND (m.ends_at IS NULL OR m.ends_at > now())) THEN RETURN; END IF;
  ELSIF p_action = 'quest_highlighted' THEN
    IF NOT EXISTS (SELECT 1 FROM highlighted_quests h WHERE h.quest_id = v_id AND h.user_id = p_actor) THEN RETURN; END IF;
  ELSIF p_action = 'followed' THEN
    IF NOT EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = p_actor AND lower(f.target_type::text) = v_type
                   AND f.target_id::text = p_id) THEN RETURN; END IF;
  END IF;

  IF v_type = 'guild' THEN
    RETURN QUERY SELECT 'guild'::text, g.id::text, g.name, NULL::text, v_excerpt, 'GUILD'::text, g.id::text, g.name
      FROM guilds g WHERE g.id = v_id AND NOT coalesce(g.is_deleted, false) AND NOT coalesce(g.is_draft, false);
  ELSIF v_type = 'company' THEN
    RETURN QUERY SELECT 'company'::text, c.id::text, c.name, NULL::text, v_excerpt, 'COMPANY'::text, c.id::text, c.name
      FROM companies c WHERE c.id = v_id AND NOT coalesce(c.is_deleted, false) AND c.merged_into_id IS NULL;
  ELSIF v_type = 'quest' THEN
    RETURN QUERY SELECT 'quest'::text, q.id::text, q.title, NULL::text, v_excerpt, 'QUEST'::text, q.id::text, q.title
      FROM quests q WHERE q.id = v_id AND NOT coalesce(q.is_deleted, false) AND NOT coalesce(q.is_draft, false)
        AND public.quest_access_level(q.id, auth.uid()) <> 'none';
  ELSIF v_type = 'quest_update' THEN
    RETURN QUERY SELECT 'quest_update'::text, qu.id::text, coalesce(nullif(btrim(qu.title), ''), q.title), q.id::text,
        v_excerpt, 'QUEST'::text, q.id::text, q.title
      FROM quest_updates qu JOIN quests q ON q.id = qu.quest_id
      WHERE qu.id = v_id AND NOT coalesce(qu.is_deleted, false) AND NOT coalesce(qu.is_draft, false)
        AND NOT coalesce(q.is_deleted, false) AND public.quest_access_level(q.id, auth.uid()) <> 'none';
  ELSIF v_type = 'quest_proposal' THEN
    RETURN QUERY SELECT 'quest_proposal'::text, qp.id::text, coalesce(nullif(btrim(qp.title), ''), q.title), q.id::text,
        v_excerpt, 'QUEST'::text, q.id::text, q.title
      FROM quest_proposals qp JOIN quests q ON q.id = qp.quest_id
      WHERE qp.id = v_id AND NOT coalesce(q.is_deleted, false) AND public.quest_access_level(q.id, auth.uid()) <> 'none';
  ELSIF v_type IN ('post', 'feed_post') THEN
    RETURN QUERY SELECT 'post'::text, fp.id::text, left(fp.content, 120), NULL::text, v_excerpt,
        pl.place_type, pl.place_id, pl.place_name
      FROM feed_posts fp LEFT JOIN LATERAL public.fil_place(fp.context_type::text, fp.context_id::text) pl ON true
      WHERE fp.id = v_id AND NOT coalesce(fp.is_deleted, false);
  ELSIF v_type = 'user' THEN
    RETURN QUERY SELECT 'user'::text, pr.user_id::text, pr.name, NULL::text, v_excerpt, 'USER'::text, pr.user_id::text, pr.name
      FROM profiles pr WHERE pr.user_id = v_id;
  ELSIF v_type = 'pod' THEN
    RETURN QUERY SELECT 'pod'::text, po.id::text, po.name, NULL::text, v_excerpt, 'POD'::text, po.id::text, po.name
      FROM pods po WHERE po.id = v_id AND NOT coalesce(po.is_deleted, false) AND NOT coalesce(po.is_draft, false);
  ELSIF v_type = 'course' THEN
    RETURN QUERY SELECT 'course'::text, co.id::text, co.title, NULL::text, v_excerpt, 'COURSE'::text, co.id::text, co.title
      FROM courses co WHERE co.id = v_id AND NOT coalesce(co.is_deleted, false) AND coalesce(co.is_published, false);
  ELSIF v_type = 'service' THEN
    RETURN QUERY SELECT 'service'::text, s.id::text, s.title, NULL::text, v_excerpt, 'SERVICE'::text, s.id::text, s.title
      FROM services s WHERE s.id = v_id AND NOT coalesce(s.is_deleted, false) AND NOT coalesce(s.is_draft, false);
  ELSIF v_type = 'event' THEN
    RETURN QUERY SELECT 'event'::text, e.id::text, e.title, e.guild_id::text, v_excerpt, 'GUILD'::text, g.id::text, g.name
      FROM guild_events e JOIN guilds g ON g.id = e.guild_id AND NOT coalesce(g.is_deleted, false)
      WHERE e.id = v_id AND NOT coalesce(e.is_cancelled, false);
  ELSIF v_type = 'territory' THEN
    RETURN QUERY SELECT 'territory'::text, t.id::text, t.name, NULL::text, v_excerpt, 'TERRITORY'::text, t.id::text, t.name
      FROM territories t WHERE t.id = v_id AND NOT coalesce(t.is_deleted, false);
  ELSIF v_type = 'topic' THEN
    RETURN QUERY SELECT 'topic'::text, tp.id::text, tp.name, NULL::text, v_excerpt, NULL::text, NULL::text, NULL::text
      FROM topics tp WHERE tp.id = v_id AND NOT coalesce(tp.is_deleted, false);
  ELSIF p_action = 'comment_created' THEN
    -- Commentaire sur une cible sans page (accomplissement…) : le commentaire seul, déjà relu plus haut.
    RETURN QUERY SELECT v_type, p_id, NULL::text, NULL::text, v_excerpt, NULL::text, NULL::text, NULL::text;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.fil_stream(
  p_scope text DEFAULT 'all', p_kinds text[] DEFAULT NULL, p_limit integer DEFAULT 30,
  p_before timestamptz DEFAULT NULL, p_before_key text DEFAULT NULL,
  p_source text DEFAULT NULL, p_topic_ids uuid[] DEFAULT NULL, p_territory_ids uuid[] DEFAULT NULL,
  p_search text DEFAULT NULL, p_media text DEFAULT NULL)
RETURNS TABLE (
  item_key text, kind text, item_id text, created_at timestamptz,
  actor_id uuid, actor_name text, actor_avatar text, action text, title text,
  target_type text, target_id text, target_name text, parent_id text,
  excerpt text, image_url text, place_type text, place_id text, place_name text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH params AS (
    SELECT auth.uid() AS uid,
      CASE WHEN lower(coalesce(p_scope, 'all')) = 'following' THEN 'following' ELSE 'all' END AS scope,
      least(greatest(coalesce(p_limit, 30), 1), 60) AS lim,
      coalesce(p_before, 'infinity'::timestamptz) AS upto,
      -- Un filtre de média ne garde que les publications.
      CASE WHEN nullif(p_media, '') IS NOT NULL THEN ARRAY['posts']
           ELSE coalesce(p_kinds, ARRAY['posts', 'interactions', 'quests', 'entities']) END AS kinds,
      nullif(nullif(upper(btrim(coalesce(p_source, ''))), ''), 'ALL') AS source,
      CASE WHEN nullif(btrim(coalesce(p_search, '')), '') IS NULL THEN NULL
           ELSE '%' || replace(replace(replace(lower(btrim(p_search)), '\', '\\'), '%', '\%'), '_', '\_') || '%' END AS pat
  ),
  my_follows AS (
    SELECT upper(f.target_type::text) AS ttype, f.target_id::text AS tid
    FROM follows f, params p WHERE p.scope = 'following' AND p.uid IS NOT NULL AND f.follower_id = p.uid
  ),
  followed_users AS (SELECT tid FROM my_follows WHERE ttype = 'USER'),
  -- Entités suivies et celles dont la personne fait partie.
  my_places AS (
    SELECT ttype, tid FROM my_follows WHERE ttype <> 'USER'
    UNION SELECT 'GUILD', gm.guild_id::text FROM guild_members gm, params p WHERE p.scope = 'following' AND gm.user_id = p.uid
    UNION SELECT 'COMPANY', cm.company_id::text FROM company_members cm, params p WHERE p.scope = 'following' AND cm.user_id = p.uid
    UNION SELECT 'POD', pm.pod_id::text FROM pod_members pm, params p WHERE p.scope = 'following' AND pm.user_id = p.uid
    UNION SELECT 'QUEST', qp.quest_id::text FROM quest_participants qp, params p
      WHERE p.scope = 'following' AND qp.user_id = p.uid AND (qp.ends_at IS NULL OR qp.ends_at > now())
    UNION SELECT 'QUEST', q.id::text FROM quests q, params p WHERE p.scope = 'following' AND q.created_by_user_id = p.uid
  ),
  posts AS (
    SELECT 'post:' || fp.id::text AS item_key, 'post'::text AS kind, fp.id::text AS item_id, fp.created_at,
      fp.author_user_id AS actor_id, fp.context_type::text AS action, NULL::text AS title,
      NULL::text AS target_type, NULL::text AS target_id, NULL::text AS target_name, NULL::text AS parent_id,
      left(fp.content, 300) AS excerpt, NULL::text AS image_url, pl.place_type, pl.place_id, pl.place_name
    FROM params p
    JOIN feed_posts fp ON NOT coalesce(fp.is_deleted, false) AND fp.created_at <= p.upto
    LEFT JOIN LATERAL public.fil_place(fp.context_type::text, fp.context_id::text) pl ON true
    WHERE 'posts' = ANY (p.kinds)
      AND public.fil_before(fp.created_at, 'post:' || fp.id::text, p_before, p_before_key)
      AND (p.scope = 'all' OR (fp.author_user_id IS DISTINCT FROM p.uid AND (
            fp.author_user_id::text IN (SELECT tid FROM followed_users)
            OR EXISTS (SELECT 1 FROM my_places m WHERE m.ttype = pl.place_type AND m.tid = pl.place_id))))
      AND (p.source IS NULL OR pl.place_type = p.source)
      AND (coalesce(cardinality(p_topic_ids), 0) = 0 OR EXISTS (SELECT 1 FROM post_topics pt
            WHERE pt.post_id = fp.id AND pt.topic_id::text = ANY (p_topic_ids::text[])))
      AND (coalesce(cardinality(p_territory_ids), 0) = 0 OR EXISTS (SELECT 1 FROM post_territories pt
            WHERE pt.post_id = fp.id AND pt.territory_id::text = ANY (p_territory_ids::text[])))
      AND (nullif(p_media, '') IS NULL OR CASE lower(p_media)
            WHEN 'text' THEN NOT EXISTS (SELECT 1 FROM post_attachments pa WHERE pa.post_id = fp.id)
            WHEN 'image' THEN EXISTS (SELECT 1 FROM post_attachments pa WHERE pa.post_id = fp.id AND upper(pa.type::text) = 'IMAGE')
            WHEN 'video' THEN EXISTS (SELECT 1 FROM post_attachments pa WHERE pa.post_id = fp.id AND upper(pa.type::text) = 'VIDEO_LINK')
            WHEN 'link' THEN EXISTS (SELECT 1 FROM post_attachments pa WHERE pa.post_id = fp.id AND upper(pa.type::text) = 'LINK')
            WHEN 'document' THEN EXISTS (SELECT 1 FROM post_attachments pa WHERE pa.post_id = fp.id AND upper(pa.type::text) = 'DOCUMENT')
            ELSE true END)
      AND public.fil_search_ok(p.pat, fp.author_user_id, fp.content)
    ORDER BY fp.created_at DESC, 'post:' || fp.id::text COLLATE "C" DESC
    LIMIT (SELECT lim FROM params)
  ),
  updates AS (
    SELECT 'quest_update:' || qu.id::text AS item_key, 'quest_update'::text AS kind, qu.id::text AS item_id, qu.created_at,
      qu.author_id AS actor_id, NULL::text AS action, qu.title,
      'quest'::text AS target_type, q.id::text AS target_id, q.title AS target_name, NULL::text AS parent_id,
      left(qu.content, 300) AS excerpt, qu.image_url, 'QUEST'::text AS place_type, q.id::text AS place_id, q.title AS place_name
    FROM params p
    JOIN quest_updates qu ON NOT coalesce(qu.is_deleted, false) AND NOT coalesce(qu.is_draft, false) AND qu.created_at <= p.upto
    JOIN quests q ON q.id = qu.quest_id AND NOT coalesce(q.is_deleted, false)
    WHERE 'posts' = ANY (p.kinds) AND nullif(p_media, '') IS NULL
      AND public.fil_before(qu.created_at, 'quest_update:' || qu.id::text, p_before, p_before_key)
      AND (p.scope = 'all' OR (qu.author_id IS DISTINCT FROM p.uid AND (
            EXISTS (SELECT 1 FROM my_places m WHERE m.ttype = 'QUEST' AND m.tid = q.id::text)
            OR EXISTS (SELECT 1 FROM my_places m WHERE m.ttype = 'GUILD' AND m.tid = q.guild_id::text))))
      AND (p.source IS NULL OR p.source = 'QUEST')
      AND public.fil_entity_tagged('QUEST', q.id::text, p_topic_ids, p_territory_ids)
      AND public.fil_search_ok(p.pat, qu.author_id, concat_ws(' ', qu.title, qu.content, q.title))
    ORDER BY qu.created_at DESC, 'quest_update:' || qu.id::text COLLATE "C" DESC
    LIMIT (SELECT lim FROM params)
  ),
  interactions AS (
    SELECT 'interaction:' || a.id::text AS item_key, 'interaction'::text AS kind, a.id::text AS item_id, a.created_at,
      a.actor_user_id AS actor_id, a.action_type AS action, NULL::text AS title,
      t.target_type, t.target_id, t.target_name, t.parent_id, t.excerpt, NULL::text AS image_url,
      t.place_type, t.place_id, t.place_name
    FROM params p
    JOIN activity_log a ON a.created_at <= p.upto
      AND a.action_type IN ('guild_joined', 'company_joined', 'pod_joined', 'quest_joined', 'quest_highlighted',
                            'followed', 'post_upvoted', 'comment_created', 'course_enrolled', 'event_registered', 'quest_funded')
    CROSS JOIN LATERAL public.fil_activity_target(a.action_type, a.target_type, a.target_id, a.metadata, a.actor_user_id) t
    WHERE 'interactions' = ANY (p.kinds) AND nullif(p_media, '') IS NULL
      AND public.fil_before(a.created_at, 'interaction:' || a.id::text, p_before, p_before_key)
      AND (p.scope = 'all' OR (a.actor_user_id IS DISTINCT FROM p.uid AND (
            a.actor_user_id::text IN (SELECT tid FROM followed_users)
            OR EXISTS (SELECT 1 FROM my_places m WHERE m.ttype = upper(t.target_type) AND m.tid = t.target_id)
            OR EXISTS (SELECT 1 FROM my_places m WHERE m.ttype = t.place_type AND m.tid = t.place_id)
            OR (t.target_type = 'user' AND t.target_id = p.uid::text))))
      AND (p.source IS NULL OR t.place_type = p.source)
      AND public.fil_entity_tagged(t.place_type, t.place_id, p_topic_ids, p_territory_ids)
      AND public.fil_search_ok(p.pat, a.actor_user_id, concat_ws(' ', t.target_name, t.place_name, t.excerpt))
      -- La même action sur la même cible dans l'heure : la dernière seulement (les commentaires restent chacun).
      AND (a.action_type = 'comment_created' OR NOT EXISTS (
            SELECT 1 FROM activity_log b
            WHERE b.actor_user_id = a.actor_user_id AND b.action_type = a.action_type
              AND b.target_id = a.target_id AND lower(b.target_type) = lower(a.target_type) AND b.id <> a.id
              AND b.created_at >= a.created_at AND b.created_at < a.created_at + interval '1 hour'
              AND (b.created_at > a.created_at OR b.id::text > a.id::text)))
      -- Un abonnement à ce que la personne a rejoint avant, ou dans l'heure : l'arrivée suffit.
      AND NOT (a.action_type = 'followed' AND (
            EXISTS (SELECT 1 FROM activity_log b
              WHERE b.actor_user_id = a.actor_user_id
                AND b.action_type IN ('guild_joined', 'company_joined', 'pod_joined', 'quest_joined')
                AND b.target_id = a.target_id AND lower(b.target_type) = lower(a.target_type)
                AND b.created_at <= a.created_at + interval '1 hour')
            OR (lower(a.target_type) = 'guild' AND EXISTS (SELECT 1 FROM guild_members m
                  WHERE m.guild_id = public.fil_uuid(a.target_id) AND m.user_id = a.actor_user_id
                    AND coalesce(m.joined_at, '-infinity'::timestamptz) <= a.created_at + interval '1 hour'))
            OR (lower(a.target_type) = 'company' AND EXISTS (SELECT 1 FROM company_members m
                  WHERE m.company_id = public.fil_uuid(a.target_id) AND m.user_id = a.actor_user_id
                    AND coalesce(m.joined_at, '-infinity'::timestamptz) <= a.created_at + interval '1 hour'))
            OR (lower(a.target_type) = 'pod' AND EXISTS (SELECT 1 FROM pod_members m
                  WHERE m.pod_id = public.fil_uuid(a.target_id) AND m.user_id = a.actor_user_id
                    AND coalesce(m.joined_at, '-infinity'::timestamptz) <= a.created_at + interval '1 hour'))))
      -- Le créateur qui rejoint ou suit ce qu'il vient de créer : « nouvelle guilde » ou « nouvelle quête » le dit déjà.
      AND NOT ('entities' = ANY (p.kinds) AND a.action_type IN ('guild_joined', 'followed') AND lower(a.target_type) = 'guild'
            AND EXISTS (SELECT 1 FROM guilds g WHERE g.id = public.fil_uuid(a.target_id)
              AND g.created_by_user_id = a.actor_user_id AND a.created_at < g.created_at + interval '1 hour'))
      AND NOT ('quests' = ANY (p.kinds) AND a.action_type IN ('quest_joined', 'followed') AND lower(a.target_type) = 'quest'
            AND EXISTS (SELECT 1 FROM quests q WHERE q.id = public.fil_uuid(a.target_id)
              AND q.created_by_user_id = a.actor_user_id AND a.created_at < q.created_at + interval '1 hour'))
    ORDER BY a.created_at DESC, 'interaction:' || a.id::text COLLATE "C" DESC
    LIMIT (SELECT lim FROM params)
  ),
  new_quests AS (
    SELECT 'quest:' || q.id::text AS item_key, 'new_quest'::text AS kind, q.id::text AS item_id, q.created_at,
      q.created_by_user_id AS actor_id, NULL::text AS action, q.title,
      'quest'::text AS target_type, q.id::text AS target_id, q.title AS target_name, q.guild_id::text AS parent_id,
      left(q.description, 300) AS excerpt, q.cover_image_url AS image_url,
      CASE WHEN g.id IS NOT NULL THEN 'GUILD' END AS place_type, g.id::text AS place_id, g.name AS place_name
    FROM params p
    JOIN quests q ON NOT coalesce(q.is_deleted, false) AND NOT coalesce(q.is_draft, false)
      AND coalesce(q.status::text, '') <> 'DRAFT' AND q.created_at <= p.upto
    LEFT JOIN guilds g ON g.id = q.guild_id AND NOT coalesce(g.is_deleted, false)
    WHERE 'quests' = ANY (p.kinds) AND nullif(p_media, '') IS NULL
      AND public.fil_before(q.created_at, 'quest:' || q.id::text, p_before, p_before_key)
      -- Les règles de quests le font déjà ; dit ici aussi, une quête cachée ne s'annonce qu'à qui la voit.
      AND public.quest_access_level(q.id, p.uid) <> 'none'
      AND (p.scope = 'all' OR (q.created_by_user_id IS DISTINCT FROM p.uid AND (
            q.created_by_user_id::text IN (SELECT tid FROM followed_users)
            OR EXISTS (SELECT 1 FROM my_places m WHERE m.ttype = 'GUILD' AND m.tid = q.guild_id::text)
            OR EXISTS (SELECT 1 FROM my_places m WHERE m.ttype = 'COMPANY' AND m.tid = q.company_id::text))))
      AND (p.source IS NULL OR p.source = 'QUEST')
      AND public.fil_entity_tagged('QUEST', q.id::text, p_topic_ids, p_territory_ids)
      AND public.fil_search_ok(p.pat, q.created_by_user_id, concat_ws(' ', q.title, q.description, g.name))
    ORDER BY q.created_at DESC, 'quest:' || q.id::text COLLATE "C" DESC
    LIMIT (SELECT lim FROM params)
  ),
  new_guilds AS (
    SELECT 'guild:' || g.id::text AS item_key, 'new_entity'::text AS kind, g.id::text AS item_id, g.created_at,
      g.created_by_user_id AS actor_id,
      CASE WHEN coalesce(g.is_physical_place, false) THEN 'place' WHEN g.type::text = 'NETWORK' THEN 'network' ELSE 'guild' END AS action,
      g.name AS title, 'guild'::text AS target_type, g.id::text AS target_id, g.name AS target_name, NULL::text AS parent_id,
      left(g.description, 300) AS excerpt, g.logo_url AS image_url, 'GUILD'::text AS place_type, g.id::text AS place_id, g.name AS place_name
    FROM params p
    JOIN guilds g ON NOT coalesce(g.is_deleted, false) AND NOT coalesce(g.is_draft, false) AND g.created_at <= p.upto
    WHERE 'entities' = ANY (p.kinds) AND nullif(p_media, '') IS NULL
      AND public.fil_before(g.created_at, 'guild:' || g.id::text, p_before, p_before_key)
      AND (p.scope = 'all' OR (g.created_by_user_id IS DISTINCT FROM p.uid
            AND g.created_by_user_id::text IN (SELECT tid FROM followed_users)))
      AND (p.source IS NULL OR p.source = 'GUILD')
      AND public.fil_entity_tagged('GUILD', g.id::text, p_topic_ids, p_territory_ids)
      AND public.fil_search_ok(p.pat, g.created_by_user_id, concat_ws(' ', g.name, g.description))
    ORDER BY g.created_at DESC, 'guild:' || g.id::text COLLATE "C" DESC
    LIMIT (SELECT lim FROM params)
  ),
  new_companies AS (
    SELECT 'company:' || c.id::text AS item_key, 'new_entity'::text AS kind, c.id::text AS item_id, c.created_at,
      NULL::uuid AS actor_id, 'company'::text AS action,
      c.name AS title, 'company'::text AS target_type, c.id::text AS target_id, c.name AS target_name, NULL::text AS parent_id,
      left(coalesce(c.description, c.mission_statement), 300) AS excerpt, c.logo_url AS image_url,
      'COMPANY'::text AS place_type, c.id::text AS place_id, c.name AS place_name
    FROM params p
    JOIN companies c ON NOT coalesce(c.is_deleted, false) AND c.merged_into_id IS NULL AND c.converted_to_guild_id IS NULL
      AND c.created_at <= p.upto
    WHERE 'entities' = ANY (p.kinds) AND nullif(p_media, '') IS NULL
      AND public.fil_before(c.created_at, 'company:' || c.id::text, p_before, p_before_key)
      -- Une organisation n'a pas de créateur enregistré : dans « Mes suivis », celles qu'une de ses guildes a ajoutées.
      AND (p.scope = 'all' OR EXISTS (SELECT 1 FROM my_places m WHERE m.ttype = 'GUILD' AND m.tid = c.added_by_guild_id::text))
      AND (p.source IS NULL OR p.source = 'COMPANY')
      AND public.fil_entity_tagged('COMPANY', c.id::text, p_topic_ids, p_territory_ids)
      AND public.fil_search_ok(p.pat, NULL, concat_ws(' ', c.name, c.description, c.mission_statement))
    ORDER BY c.created_at DESC, 'company:' || c.id::text COLLATE "C" DESC
    LIMIT (SELECT lim FROM params)
  ),
  items AS (
    SELECT * FROM posts UNION ALL SELECT * FROM updates UNION ALL SELECT * FROM interactions
    UNION ALL SELECT * FROM new_quests UNION ALL SELECT * FROM new_guilds UNION ALL SELECT * FROM new_companies
  )
  SELECT i.item_key, i.kind, i.item_id, i.created_at, i.actor_id, pr.name, pr.avatar_url, i.action, i.title,
    i.target_type, i.target_id, i.target_name, i.parent_id, i.excerpt, i.image_url, i.place_type, i.place_id, i.place_name
  FROM items i
  LEFT JOIN profiles pr ON pr.user_id = i.actor_id
  ORDER BY i.created_at DESC, i.item_key COLLATE "C" DESC
  LIMIT (SELECT lim FROM params)
$$;

REVOKE ALL ON FUNCTION public.fil_uuid(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.fil_before(timestamptz, text, timestamptz, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.fil_search_ok(text, uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.fil_entity_tagged(text, text, uuid[], uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.fil_place(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.fil_activity_target(text, text, text, jsonb, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.fil_stream(text, text[], integer, timestamptz, text, text, uuid[], uuid[], text, text) FROM PUBLIC;
-- Toutes en SECURITY INVOKER : les appeler ne donne rien de plus que les politiques des tables. Les visiteurs voient
-- ce que les politiques leur ouvrent ; activity_log leur est fermé, donc aucune interaction.
GRANT EXECUTE ON FUNCTION public.fil_uuid(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fil_before(timestamptz, text, timestamptz, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fil_search_ok(text, uuid, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fil_entity_tagged(text, text, uuid[], uuid[]) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fil_place(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fil_activity_target(text, text, text, jsonb, uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fil_stream(text, text[], integer, timestamptz, text, text, uuid[], uuid[], text, text) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
