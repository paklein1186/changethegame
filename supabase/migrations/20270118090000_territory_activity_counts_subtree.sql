-- Compteurs de la carte et du classement des territoires : un territoire compte ce qui lui est rattaché
-- et tout ce que contiennent ses sous-territoires (province = ses communes, région = ses provinces,
-- bio-région = ses territoires membres), comme l'onglet Résumé (décision de PA, 2026-12-14 : la Province
-- de Namur affichait 0 quête alors qu'une de ses communes en avait une).
-- Chaque quête, guilde, organisation ou pod compte une seule fois par territoire, même rattaché à
-- plusieurs de ses communes ; les fiches supprimées ou en brouillon ne comptent pas.
-- SECURITY INVOKER comme avant : les règles de lecture du lecteur s'appliquent (une quête cachée n'est
-- comptée que pour qui la voit).
CREATE OR REPLACE FUNCTION public.territory_activity_counts()
RETURNS TABLE(territory_id uuid, quests integer, entities integer, memories integer, top_topics text[])
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  WITH RECURSIVE scope(root_id, id) AS (
    SELECT t.id, t.id FROM territories t WHERE NOT t.is_deleted
    UNION
    SELECT s.root_id, c.id
    FROM scope s
    JOIN (
      SELECT ch.parent_id AS up_id, ch.id FROM territories ch WHERE ch.parent_id IS NOT NULL AND NOT ch.is_deleted
      UNION
      SELECT bm.bioregion_id, bm.territory_id FROM bioregion_members bm
    ) c ON c.up_id = s.id
  ), sq AS (
    SELECT DISTINCT s.root_id, qu.id AS quest_id
    FROM scope s
    JOIN quest_territories qt ON qt.territory_id = s.id
    JOIN quests qu ON qu.id = qt.quest_id
    WHERE NOT coalesce(qu.is_deleted, false) AND NOT coalesce(qu.is_draft, false)
  ), q AS (
    SELECT sq.root_id, count(*)::int AS n FROM sq GROUP BY 1
  ), se AS (
    SELECT s.root_id, 'g' AS kind, g.id
    FROM scope s JOIN guild_territories gt ON gt.territory_id = s.id JOIN guilds g ON g.id = gt.guild_id
    WHERE NOT coalesce(g.is_deleted, false) AND NOT coalesce(g.is_draft, false)
    UNION
    SELECT s.root_id, 'c', c.id
    FROM scope s JOIN company_territories ct ON ct.territory_id = s.id JOIN companies c ON c.id = ct.company_id
    WHERE NOT coalesce(c.is_deleted, false)
    UNION
    SELECT s.root_id, 'p', p.id
    FROM scope s JOIN pod_territories pt ON pt.territory_id = s.id JOIN pods p ON p.id = pt.pod_id
    WHERE NOT coalesce(p.is_deleted, false) AND NOT coalesce(p.is_draft, false)
  ), e AS (
    SELECT se.root_id, count(*)::int AS n FROM se GROUP BY 1
  ), m AS (
    SELECT x.root_id, count(*)::int AS n
    FROM (SELECT DISTINCT s.root_id, tm.id FROM scope s JOIN territory_memory tm ON tm.territory_id = s.id) x
    GROUP BY 1
  ), tp AS (
    SELECT sq.root_id, tpc.name, count(*) AS n
    FROM sq
    JOIN quest_topics qto ON qto.quest_id = sq.quest_id
    JOIN topics tpc ON tpc.id = qto.topic_id
    WHERE tpc.name IS NOT NULL
    GROUP BY 1, 2
  ), top AS (
    SELECT tp.root_id, (array_agg(tp.name ORDER BY tp.n DESC, tp.name))[1:3] AS names FROM tp GROUP BY 1
  )
  SELECT t.id, coalesce(q.n, 0), coalesce(e.n, 0), coalesce(m.n, 0), coalesce(top.names, '{}'::text[])
  FROM territories t
  LEFT JOIN q ON q.root_id = t.id
  LEFT JOIN e ON e.root_id = t.id
  LEFT JOIN m ON m.root_id = t.id
  LEFT JOIN top ON top.root_id = t.id
  WHERE NOT t.is_deleted
$$;
REVOKE ALL ON FUNCTION public.territory_activity_counts() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.territory_activity_counts() TO anon, authenticated, service_role;
