-- Nouvelles des quêtes et publications, au même endroit (PA, 2026-12-14). Les nouvelles de quête (quest_updates)
-- ne sortaient pas de la page de la quête : le Fil › Suivis ne lisait que les publications, la home n'en montrait
-- qu'un titre, l'aperçu d'une guilde aucune. Une seule lecture, SECURITY INVOKER : les politiques de quest_updates et
-- feed_posts décident de ce que la personne voit (une nouvelle réservée à l'équipe reste à l'équipe).
--
-- Portées :
--   'me'    : ce que suit la personne. Nouvelles des quêtes qu'elle suit ou dont elle fait partie, et de toutes les
--             quêtes des guildes qu'elle suit ou dont elle est membre (PA : suivre une guilde, c'est suivre ses
--             quêtes) ; publications des entités et des personnes qu'elle suit. Ses propres écrits n'y sont pas.
--   'guild' : publications de la guilde et de ses quêtes, nouvelles de ses quêtes.
--   'quest' : nouvelles et publications de la quête.
-- p_kinds limite aux 'quest_update' ou aux 'post' ; p_before pagine.
CREATE OR REPLACE FUNCTION public.network_news(
  p_scope text DEFAULT 'me', p_id uuid DEFAULT NULL, p_limit integer DEFAULT 20,
  p_before timestamptz DEFAULT NULL, p_kinds text[] DEFAULT NULL)
RETURNS TABLE (
  kind text, item_id uuid, created_at timestamptz, author_id uuid, author_name text, author_avatar text,
  title text, content text, image_url text, quest_id uuid, quest_title text, guild_id uuid, guild_name text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH params AS (
    SELECT auth.uid() AS uid, lower(coalesce(p_scope, 'me')) AS scope,
      least(greatest(coalesce(p_limit, 20), 1), 60) AS lim, coalesce(p_before, 'infinity'::timestamptz) AS before
  ),
  my_follows AS (
    SELECT upper(f.target_type) AS ttype, f.target_id::text AS tid
    FROM follows f, params p WHERE p.scope = 'me' AND p.uid IS NOT NULL AND f.follower_id = p.uid
  ),
  my_guilds AS (
    SELECT tid FROM my_follows WHERE ttype = 'GUILD'
    UNION SELECT gm.guild_id::text FROM guild_members gm, params p WHERE p.scope = 'me' AND gm.user_id = p.uid
  ),
  my_quests AS (
    SELECT tid FROM my_follows WHERE ttype = 'QUEST'
    UNION SELECT qp.quest_id::text FROM quest_participants qp, params p
      WHERE p.scope = 'me' AND qp.user_id = p.uid AND (qp.ends_at IS NULL OR qp.ends_at > now())
    UNION SELECT q.id::text FROM quests q, params p WHERE p.scope = 'me' AND q.created_by_user_id = p.uid
  ),
  updates AS (
    SELECT 'quest_update'::text AS kind, qu.id AS item_id, qu.created_at, qu.author_id,
      nullif(btrim(qu.posted_as_label), '') AS posted_as, qu.title, qu.content, qu.image_url,
      q.id AS quest_id, q.title AS quest_title, q.guild_id
    FROM params p
    JOIN quest_updates qu ON NOT coalesce(qu.is_deleted, false) AND NOT coalesce(qu.is_draft, false) AND qu.created_at < p.before
    JOIN quests q ON q.id = qu.quest_id AND NOT coalesce(q.is_deleted, false)
    WHERE (p_kinds IS NULL OR 'quest_update' = ANY (p_kinds))
      AND CASE p.scope
        WHEN 'me' THEN qu.author_id IS DISTINCT FROM p.uid
          AND (q.id::text IN (SELECT tid FROM my_quests) OR q.guild_id::text IN (SELECT tid FROM my_guilds))
        WHEN 'guild' THEN q.guild_id = p_id
        WHEN 'quest' THEN q.id = p_id
        ELSE false END
    ORDER BY qu.created_at DESC
    LIMIT (SELECT lim FROM params)
  ),
  posts AS (
    SELECT 'post'::text AS kind, fp.id AS item_id, fp.created_at, fp.author_user_id AS author_id,
      nullif(btrim(fp.posted_as_label), '') AS posted_as, NULL::text AS title, fp.content,
      (SELECT coalesce(pa.thumbnail_url, pa.url) FROM post_attachments pa
        WHERE pa.post_id = fp.id AND (pa.mime_type LIKE 'image/%' OR upper(pa.type) = 'IMAGE')
        ORDER BY pa.sort_order LIMIT 1) AS image_url,
      CASE WHEN fp.context_type = 'QUEST' THEN fp.context_id END AS quest_id,
      NULL::text AS quest_title,
      CASE WHEN fp.context_type = 'GUILD' THEN fp.context_id END AS guild_id
    FROM params p
    JOIN feed_posts fp ON NOT coalesce(fp.is_deleted, false) AND fp.created_at < p.before AND fp.room_id IS NULL
    WHERE (p_kinds IS NULL OR 'post' = ANY (p_kinds))
      AND fp.reshared_post_id IS NULL
      AND CASE p.scope
        WHEN 'me' THEN fp.author_user_id IS DISTINCT FROM p.uid AND (
          EXISTS (SELECT 1 FROM my_follows f WHERE f.ttype = 'USER' AND f.tid = fp.author_user_id::text)
          OR EXISTS (SELECT 1 FROM my_follows f WHERE f.ttype = fp.context_type AND f.tid = fp.context_id::text))
        WHEN 'guild' THEN (fp.context_type = 'GUILD' AND fp.context_id = p_id)
          OR (fp.context_type = 'QUEST' AND fp.context_id IN (
            SELECT q.id FROM quests q WHERE q.guild_id = p_id AND NOT coalesce(q.is_deleted, false)))
        WHEN 'quest' THEN fp.context_type = 'QUEST' AND fp.context_id = p_id
        ELSE false END
    ORDER BY fp.created_at DESC
    LIMIT (SELECT lim FROM params)
  ),
  items AS (SELECT * FROM updates UNION ALL SELECT * FROM posts)
  SELECT i.kind, i.item_id, i.created_at, i.author_id,
    coalesce(i.posted_as, pr.name), pr.avatar_url,
    i.title, i.content, i.image_url,
    i.quest_id, coalesce(i.quest_title, q.title), coalesce(i.guild_id, q.guild_id), g.name
  FROM items i
  LEFT JOIN profiles pr ON pr.user_id = i.author_id
  LEFT JOIN quests q ON q.id = i.quest_id
  LEFT JOIN guilds g ON g.id = coalesce(i.guild_id, q.guild_id)
  ORDER BY i.created_at DESC
  LIMIT (SELECT lim FROM params)
$$;
REVOKE ALL ON FUNCTION public.network_news(text, uuid, integer, timestamptz, text[]) FROM PUBLIC;
-- Les visiteurs lisent les nouvelles d'une guilde ou d'une quête que les politiques leur ouvrent ; 'me' ne leur rend rien.
GRANT EXECUTE ON FUNCTION public.network_news(text, uuid, integer, timestamptz, text[]) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
