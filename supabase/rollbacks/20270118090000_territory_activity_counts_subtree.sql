-- Annule 20270118090000_territory_activity_counts_subtree.sql : retour au compte des seuls rattachements directs.
CREATE OR REPLACE FUNCTION public.territory_activity_counts()
RETURNS TABLE (territory_id uuid, quests integer, entities integer, memories integer, top_topics text[])
LANGUAGE sql STABLE SET search_path = public AS $$
  WITH q AS (
    SELECT qt.territory_id, count(*)::int AS n FROM quest_territories qt GROUP BY 1
  ), e AS (
    SELECT x.territory_id, count(*)::int AS n FROM (
      SELECT gt.territory_id FROM guild_territories gt
      UNION ALL SELECT ct.territory_id FROM company_territories ct
      UNION ALL SELECT pt.territory_id FROM pod_territories pt
    ) x GROUP BY 1
  ), m AS (
    SELECT tm.territory_id, count(*)::int AS n FROM territory_memory tm GROUP BY 1
  ), tp AS (
    SELECT qt.territory_id, tpc.name, count(*) AS n
    FROM quest_territories qt
    JOIN quests qu ON qu.id = qt.quest_id
    JOIN quest_topics qto ON qto.quest_id = qu.id
    JOIN topics tpc ON tpc.id = qto.topic_id
    WHERE tpc.name IS NOT NULL
    GROUP BY 1, 2
  ), top AS (
    SELECT tp.territory_id, (array_agg(tp.name ORDER BY tp.n DESC, tp.name))[1:3] AS names FROM tp GROUP BY 1
  )
  SELECT t.id, coalesce(q.n, 0), coalesce(e.n, 0), coalesce(m.n, 0), coalesce(top.names, '{}'::text[])
  FROM territories t
  LEFT JOIN q ON q.territory_id = t.id
  LEFT JOIN e ON e.territory_id = t.id
  LEFT JOIN m ON m.territory_id = t.id
  LEFT JOIN top ON top.territory_id = t.id
  WHERE NOT t.is_deleted
$$;
REVOKE ALL ON FUNCTION public.territory_activity_counts() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.territory_activity_counts() TO anon, authenticated, service_role;
