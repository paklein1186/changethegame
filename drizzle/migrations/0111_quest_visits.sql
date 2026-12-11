-- « Mes quêtes en cours » triables (demande de PA, 11/12) : dernières consultées (par défaut), plus actives, plus
-- récentes, ou nombre de tâches à faire. Le tri se fait à l'écran ; la base fournit de quoi trier.

-- 1. Dernière visite d'une quête par la personne : une ligne par personne et par quête, sans historique, lue par
--    elle seule (aucune autre lecture : ce n'est pas une statistique de fréquentation).
CREATE TABLE IF NOT EXISTS public.quest_visits (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  quest_id uuid NOT NULL REFERENCES public.quests(id) ON DELETE CASCADE,
  visited_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, quest_id)
);
ALTER TABLE public.quest_visits ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "quest_visits_own_select" ON public.quest_visits;
DROP POLICY IF EXISTS "quest_visits_own_insert" ON public.quest_visits;
DROP POLICY IF EXISTS "quest_visits_own_update" ON public.quest_visits;
DROP POLICY IF EXISTS "quest_visits_own_delete" ON public.quest_visits;
CREATE POLICY "quest_visits_own_select" ON public.quest_visits FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "quest_visits_own_insert" ON public.quest_visits FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "quest_visits_own_update" ON public.quest_visits FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "quest_visits_own_delete" ON public.quest_visits FOR DELETE TO authenticated USING (user_id = auth.uid());
REVOKE ALL ON public.quest_visits FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.quest_visits TO authenticated;

-- Ouverture de la page d'une quête que la personne peut voir ; au plus une écriture toutes les 5 minutes.
CREATE OR REPLACE FUNCTION public.record_quest_visit(p_quest_id uuid)
RETURNS void
LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path = public AS $$
  INSERT INTO quest_visits (user_id, quest_id)
  SELECT auth.uid(), q.id FROM quests q WHERE q.id = p_quest_id AND auth.uid() IS NOT NULL
  ON CONFLICT (user_id, quest_id) DO UPDATE SET visited_at = now()
    WHERE quest_visits.visited_at < now() - interval '5 minutes'
$$;
REVOKE ALL ON FUNCTION public.record_quest_visit(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_quest_visit(uuid) TO authenticated;

-- 2. my_active_quests rend aussi la dernière visite, l'activité des 30 derniers jours (nouvelles publiées, tâches
--    modifiées, personnes arrivées) et la date de création, jusqu'à 30 quêtes. Conversions de types du schéma réel
--    (assignee_user_ids est text[]), comme Lovable les a appliquées le 11/12.
DROP FUNCTION IF EXISTS public.my_active_quests();
CREATE FUNCTION public.my_active_quests()
RETURNS TABLE (
  quest_id uuid, title text, status text, guild_id uuid, guild_name text, my_level text,
  last_update_title text, last_update_at timestamptz, open_needs integer,
  my_open_tasks integer, next_task_title text, next_task_due date, last_activity_at timestamptz,
  last_viewed_at timestamptz, activity_30d integer, quest_created_at timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH me AS (SELECT auth.uid() AS uid, now() - interval '30 days' AS since),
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
    greatest(m.created_at, u.created_at),
    v.visited_at,
    ((SELECT count(*) FROM quest_updates qu, me
       WHERE qu.quest_id = m.id AND NOT coalesce(qu.is_deleted, false) AND NOT coalesce(qu.is_draft, false)
         AND qu.created_at >= me.since)
     + (SELECT count(*) FROM quest_subtasks s, me WHERE s.quest_id = m.id AND s.updated_at >= me.since)
     + (SELECT count(*) FROM quest_participants p, me WHERE p.quest_id = m.id AND p.created_at >= me.since))::int,
    m.created_at
  FROM mine m
  CROSS JOIN me
  LEFT JOIN guilds g ON g.id = m.guild_id
  LEFT JOIN quest_visits v ON v.quest_id = m.id AND v.user_id = me.uid
  LEFT JOIN LATERAL (
    SELECT qu.title, qu.created_at FROM quest_updates qu
    WHERE qu.quest_id = m.id AND NOT coalesce(qu.is_deleted, false) AND NOT coalesce(qu.is_draft, false)
    ORDER BY qu.created_at DESC LIMIT 1) u ON true
  LEFT JOIN LATERAL (
    SELECT s.title, s.due_date FROM quest_subtasks s
    WHERE s.quest_id = m.id AND upper(coalesce(s.status, '')) NOT IN ('DONE', 'CANCELLED')
      AND (s.assignee_user_id = me.uid OR me.uid::text = ANY (coalesce(s.assignee_user_ids, '{}')))
    ORDER BY s.due_date NULLS LAST, s.order_index NULLS LAST, s.created_at LIMIT 1) t ON true
  WHERE m.my_level <> 'suivi'
  ORDER BY v.visited_at DESC NULLS LAST, greatest(m.created_at, u.created_at) DESC
  LIMIT 30
$$;
REVOKE ALL ON FUNCTION public.my_active_quests() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_active_quests() TO authenticated;
