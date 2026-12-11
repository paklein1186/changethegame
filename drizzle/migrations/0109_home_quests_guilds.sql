-- Home connectée (retour de PA, 11/12 : « ma home est assez vide ») : deux blocs toujours nourris, « Mes quêtes en
-- cours » et « Ce qui bouge dans mes guildes », chacun en une seule requête SECURITY INVOKER (droits de la personne,
-- ses politiques RLS s'appliquent). Plus la liste des conversations en une requête : elle en faisait deux par
-- conversation toutes les 30 secondes (146 requêtes à chaque chargement pour un compte actif).

-- 1. Les quêtes en cours où la personne est responsable, équipe ou contributrice (pas un simple suivi), avec leur
--    dernière nouvelle, leurs besoins ouverts et sa prochaine tâche.
CREATE OR REPLACE FUNCTION public.my_active_quests()
RETURNS TABLE (
  quest_id uuid, title text, status text, guild_id uuid, guild_name text, my_level text,
  last_update_title text, last_update_at timestamptz, open_needs integer,
  my_open_tasks integer, next_task_title text, next_task_due date, last_activity_at timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH me AS (SELECT auth.uid() AS uid),
  mine AS (
    SELECT DISTINCT ON (q.id) q.id, q.title, q.status::text AS status, q.guild_id, q.created_at,
      CASE
        WHEN q.created_by_user_id = me.uid THEN 'lead'
        WHEN p.access_level IS NOT NULL THEN p.access_level
        WHEN upper(coalesce(p.role::text, '')) IN ('ADMIN', 'OWNER', 'HOST', 'CO_HOST') THEN 'lead'
        ELSE 'equipe'
      END AS my_level
    FROM me
    JOIN quests q ON NOT coalesce(q.is_deleted, false) AND q.status::text NOT IN ('COMPLETED', 'CANCELLED', 'ARCHIVED')
    LEFT JOIN quest_participants p ON p.quest_id = q.id AND p.user_id = me.uid
      AND (p.ends_at IS NULL OR p.ends_at > now())
      AND upper(coalesce(p.status, 'ACTIVE')) NOT IN ('PENDING', 'REJECTED', 'DECLINED', 'LEFT', 'REMOVED', 'CANCELLED')
    WHERE me.uid IS NOT NULL AND (q.created_by_user_id = me.uid OR p.id IS NOT NULL)
    ORDER BY q.id, (q.created_by_user_id = me.uid) DESC, p.created_at
  )
  SELECT m.id, m.title, m.status, m.guild_id, g.name, m.my_level,
    u.title, u.created_at,
    (SELECT count(*)::int FROM quest_needs n WHERE n.quest_id = m.id AND upper(coalesce(n.status, 'OPEN')) = 'OPEN'),
    (SELECT count(*)::int FROM quest_subtasks s, me
      WHERE s.quest_id = m.id AND upper(coalesce(s.status, '')) NOT IN ('DONE', 'CANCELLED')
        AND (s.assignee_user_id = me.uid OR me.uid::text = ANY (coalesce(s.assignee_user_ids, '{}')))),
    t.title, t.due_date,
    greatest(m.created_at, u.created_at)
  FROM mine m
  LEFT JOIN guilds g ON g.id = m.guild_id
  LEFT JOIN LATERAL (
    SELECT qu.title, qu.created_at FROM quest_updates qu
    WHERE qu.quest_id = m.id AND NOT coalesce(qu.is_deleted, false) AND NOT coalesce(qu.is_draft, false)
    ORDER BY qu.created_at DESC LIMIT 1) u ON true
  LEFT JOIN LATERAL (
    SELECT s.title, s.due_date FROM quest_subtasks s, me
    WHERE s.quest_id = m.id AND upper(coalesce(s.status, '')) NOT IN ('DONE', 'CANCELLED')
      AND (s.assignee_user_id = me.uid OR me.uid::text = ANY (coalesce(s.assignee_user_ids, '{}')))
    ORDER BY s.due_date NULLS LAST, s.order_index NULLS LAST, s.created_at LIMIT 1) t ON true
  WHERE m.my_level <> 'suivi'
  ORDER BY greatest(m.created_at, u.created_at) DESC
  LIMIT 12
$$;
REVOKE ALL ON FUNCTION public.my_active_quests() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_active_quests() TO authenticated;

-- 2. Ce qui a bougé ces derniers jours dans les guildes dont la personne est membre ou qu'elle suit, regroupé par
--    guilde : publications des autres, nouveaux membres, nouvelles quêtes. Seules les guildes où il s'est passé
--    quelque chose sont rendues.
CREATE OR REPLACE FUNCTION public.my_guilds_activity(p_days integer DEFAULT 14)
RETURNS TABLE (
  guild_id uuid, name text, logo_url text, posts integer, last_post text, last_post_at timestamptz,
  new_members integer, new_quests integer, last_quest_id uuid, last_quest_title text, last_activity_at timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH me AS (SELECT auth.uid() AS uid, now() - make_interval(days => least(greatest(coalesce(p_days, 14), 1), 60)) AS since),
  mine AS (
    SELECT gm.guild_id FROM guild_members gm, me WHERE gm.user_id = me.uid
    UNION
    SELECT f.target_id::uuid FROM follows f, me WHERE f.follower_id = me.uid AND upper(f.target_type) = 'GUILD'
  ),
  stats AS (
    SELECT g.id, g.name, g.logo_url,
      (SELECT count(*)::int FROM feed_posts fp
        WHERE fp.context_type = 'GUILD' AND fp.context_id = g.id AND NOT coalesce(fp.is_deleted, false)
          AND fp.author_user_id IS DISTINCT FROM me.uid AND fp.created_at >= me.since) AS posts,
      lp.content AS last_post, lp.created_at AS last_post_at,
      (SELECT count(*)::int FROM guild_members gm
        WHERE gm.guild_id = g.id AND gm.user_id <> me.uid AND gm.joined_at >= me.since) AS new_members,
      (SELECT count(*)::int FROM quests q
        WHERE q.guild_id = g.id AND NOT coalesce(q.is_deleted, false) AND NOT coalesce(q.is_draft, false)
          AND q.created_at >= me.since) AS new_quests,
      lq.id AS last_quest_id, lq.title AS last_quest_title,
      greatest(lp.created_at, lq.created_at,
        (SELECT max(gm.joined_at) FROM guild_members gm WHERE gm.guild_id = g.id AND gm.user_id <> me.uid AND gm.joined_at >= me.since)) AS last_activity_at
    FROM me
    JOIN mine ON true
    JOIN guilds g ON g.id = mine.guild_id AND NOT coalesce(g.is_deleted, false)
    LEFT JOIN LATERAL (
      SELECT fp.content, fp.created_at FROM feed_posts fp
      WHERE fp.context_type = 'GUILD' AND fp.context_id = g.id AND NOT coalesce(fp.is_deleted, false)
        AND fp.author_user_id IS DISTINCT FROM me.uid AND fp.created_at >= me.since
      ORDER BY fp.created_at DESC LIMIT 1) lp ON true
    LEFT JOIN LATERAL (
      SELECT q.id, q.title, q.created_at FROM quests q
      WHERE q.guild_id = g.id AND NOT coalesce(q.is_deleted, false) AND NOT coalesce(q.is_draft, false)
        AND q.created_at >= me.since
      ORDER BY q.created_at DESC LIMIT 1) lq ON true
    WHERE me.uid IS NOT NULL
  )
  SELECT * FROM stats
  WHERE posts > 0 OR new_members > 0 OR new_quests > 0
  ORDER BY last_activity_at DESC NULLS LAST
  LIMIT 8
$$;
REVOKE ALL ON FUNCTION public.my_guilds_activity(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_guilds_activity(integer) TO authenticated;

-- 3. Les conversations de la personne : dernier message et nombre de non-lus, en une requête.
CREATE OR REPLACE FUNCTION public.my_conversation_summaries()
RETURNS TABLE (conversation_id uuid, last_content text, last_created_at timestamptz, last_sender_id uuid, unread_count integer)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT cp.conversation_id, lm.content, lm.created_at, lm.sender_id,
    (SELECT count(*)::int FROM direct_messages d
      WHERE d.conversation_id = cp.conversation_id AND NOT coalesce(d.is_deleted, false)
        AND d.created_at > coalesce(cp.last_read_at, c.created_at) AND d.sender_id <> auth.uid())
  FROM conversation_participants cp
  JOIN conversations c ON c.id = cp.conversation_id
  LEFT JOIN LATERAL (
    SELECT d.content, d.created_at, d.sender_id FROM direct_messages d
    WHERE d.conversation_id = cp.conversation_id AND NOT coalesce(d.is_deleted, false)
    ORDER BY d.created_at DESC LIMIT 1) lm ON true
  WHERE cp.user_id = auth.uid()
$$;
REVOKE ALL ON FUNCTION public.my_conversation_summaries() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_conversation_summaries() TO authenticated;