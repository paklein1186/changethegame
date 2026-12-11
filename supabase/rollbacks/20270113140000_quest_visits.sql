-- Annule 20270113140000_quest_visits.sql : my_active_quests revient à sa version du 11/12 (telle qu'appliquée,
-- avec les conversions de types), la visite des quêtes disparaît.
DROP FUNCTION IF EXISTS public.my_active_quests();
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
DROP FUNCTION IF EXISTS public.record_quest_visit(uuid);
DROP TABLE IF EXISTS public.quest_visits;
