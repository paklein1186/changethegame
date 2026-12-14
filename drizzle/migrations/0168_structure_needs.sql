-- Besoins sans quête (décision de PA, 2026-12-14 : « L'onglet ne fait pas sens pour ce genre de poste. A fusionner
-- dans Besoins (job positions = besoins sans quête ?) »).
--
-- Les offres d'emploi (job_positions) deviennent, à l'écran, des besoins portés par une organisation (company_id),
-- par une structure nommée en texte libre (organization_name) ou par une personne (created_by_user_id), hors de toute
-- quête. Aucune donnée ne bouge : la table, ses règles et ses écritures restent celles d'avant.
--
--   explore_open_needs(...)            = explore_needs (besoins des quêtes, inchangé) + besoins sans quête ouverts,
--                                        dans « Tous les besoins » seulement (les autres portées ne gardent que les
--                                        besoins qui rejoignent une compétence, et une offre n'a pas d'empreinte).
--   explore_open_needs_territories()   = explore_needs_territories + territoires des besoins sans quête.
--
-- SECURITY INVOKER : job_positions, companies, profiles et job_position_territories sont lus avec les droits de la
-- personne (une offre fermée n'est jamais listée, même à son auteur, que la règle de lecture laisse la voir) ; les
-- besoins des quêtes viennent d'explore_needs, qui applique déjà can_access_quest et le filtre de la démo FEVE.
-- Une offre d'une organisation supprimée (ou fusionnée) n'est plus listée.

CREATE OR REPLACE FUNCTION public.explore_open_needs(
  p_scope text DEFAULT 'all',
  p_territory_id uuid DEFAULT NULL,
  p_category text DEFAULT NULL,
  p_query text DEFAULT NULL,
  p_limit integer DEFAULT 30,
  p_offset integer DEFAULT 0
)
RETURNS TABLE (
  need_kind text,              -- 'quest' | 'structure'
  need_id uuid, title text, description text, category text, created_at timestamptz,
  quest_id uuid, quest_title text, owner_id uuid, owner_name text, guild_id uuid, guild_name text, guild_logo text,
  territory_names text[], match_score numeric, match_label text, match_owner_type text, match_owner_name text,
  is_mine boolean, my_proposal_pending boolean,
  bearer_type text,            -- besoin sans quête : 'company' | 'named' | 'person'
  bearer_id uuid, bearer_name text, bearer_logo text,
  contract_type text, remote_policy text, location_text text,
  total_count bigint
)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH quest_part AS (
    SELECT 'quest'::text AS need_kind, e.need_id, e.title, e.description, e.category, e.created_at,
           e.quest_id, e.quest_title, e.owner_id, e.owner_name, e.guild_id, e.guild_name, e.guild_logo,
           e.territory_names, e.match_score, e.match_label, e.match_owner_type, e.match_owner_name,
           e.is_mine, e.my_proposal_pending,
           NULL::text AS bearer_type, NULL::uuid AS bearer_id, NULL::text AS bearer_name, NULL::text AS bearer_logo,
           NULL::text AS contract_type, NULL::text AS remote_policy, NULL::text AS location_text,
           e.total_count AS part_total
    -- explore_needs plafonne à 100 lignes : l'écran n'en demande jamais plus (« Voir plus » s'arrête à 100).
    FROM public.explore_needs(p_scope, p_territory_id, p_category, p_query, 100, 0) e
  ),
  area AS (
    SELECT tc.descendant_id AS territory_id FROM public.territory_closure tc WHERE tc.ancestor_id = p_territory_id
    UNION SELECT p_territory_id WHERE p_territory_id IS NOT NULL
  ),
  jobs AS (
    SELECT jp.*, co.id AS co_id, co.name AS co_name, co.logo_url AS co_logo,
           -- Catégorie des besoins de quête la plus proche : un poste demande une compétence, un bénévolat des bras.
           CASE WHEN jp.contract_type = 'volunteer' THEN 'VOLUNTEER' ELSE 'SKILLS' END AS need_category
    FROM public.job_positions jp
    LEFT JOIN public.companies co ON co.id = jp.company_id AND coalesce(co.is_deleted, false) = false
    WHERE p_scope = 'all'
      AND jp.is_active = true
      AND (jp.company_id IS NULL OR co.id IS NOT NULL)
  ),
  structure_part AS (
    SELECT 'structure'::text AS need_kind, j.id AS need_id, j.title, j.description, j.need_category AS category, j.created_at,
           NULL::uuid AS quest_id, NULL::text AS quest_title, j.created_by_user_id AS owner_id,
           (SELECT pr.name FROM public.profiles pr WHERE pr.user_id = j.created_by_user_id) AS owner_name,
           NULL::uuid AS guild_id, NULL::text AS guild_name, NULL::text AS guild_logo,
           ARRAY(SELECT t.name FROM public.job_position_territories jt JOIN public.territories t ON t.id = jt.territory_id
                 WHERE jt.job_position_id = j.id AND coalesce(t.is_deleted, false) = false ORDER BY t.name LIMIT 3) AS territory_names,
           NULL::numeric AS match_score, NULL::text AS match_label, NULL::text AS match_owner_type, NULL::text AS match_owner_name,
           j.created_by_user_id = auth.uid() AS is_mine, false AS my_proposal_pending,
           CASE WHEN j.co_id IS NOT NULL THEN 'company'
                WHEN nullif(btrim(coalesce(j.organization_name, '')), '') IS NOT NULL THEN 'named'
                ELSE 'person' END AS bearer_type,
           CASE WHEN j.co_id IS NOT NULL THEN j.co_id
                WHEN nullif(btrim(coalesce(j.organization_name, '')), '') IS NOT NULL THEN NULL
                ELSE j.created_by_user_id END AS bearer_id,
           CASE WHEN j.co_id IS NOT NULL THEN j.co_name
                WHEN nullif(btrim(coalesce(j.organization_name, '')), '') IS NOT NULL THEN btrim(j.organization_name)
                ELSE (SELECT pr.name FROM public.profiles pr WHERE pr.user_id = j.created_by_user_id) END AS bearer_name,
           CASE WHEN j.co_id IS NOT NULL THEN j.co_logo END AS bearer_logo,
           j.contract_type, j.remote_policy, j.location_text,
           NULL::bigint AS part_total
    FROM jobs j
    WHERE (p_category IS NULL OR j.need_category = p_category)
      AND (p_query IS NULL OR btrim(p_query) = ''
           OR j.title ILIKE '%' || btrim(p_query) || '%' OR j.description ILIKE '%' || btrim(p_query) || '%'
           OR j.organization_name ILIKE '%' || btrim(p_query) || '%' OR j.co_name ILIKE '%' || btrim(p_query) || '%')
      AND (p_territory_id IS NULL
           OR EXISTS (SELECT 1 FROM public.job_position_territories jt
                      WHERE jt.job_position_id = j.id AND jt.territory_id IN (SELECT territory_id FROM area)))
  ),
  merged AS (
    SELECT * FROM quest_part
    UNION ALL
    SELECT * FROM structure_part
  )
  SELECT m.need_kind, m.need_id, m.title, m.description, m.category, m.created_at,
         m.quest_id, m.quest_title, m.owner_id, m.owner_name, m.guild_id, m.guild_name, m.guild_logo,
         m.territory_names, m.match_score, m.match_label, m.match_owner_type, m.match_owner_name,
         coalesce(m.is_mine, false), coalesce(m.my_proposal_pending, false),
         m.bearer_type, m.bearer_id, m.bearer_name, m.bearer_logo,
         m.contract_type, m.remote_policy, m.location_text,
         coalesce((SELECT max(q.part_total) FROM quest_part q), 0) + (SELECT count(*) FROM structure_part)
  FROM merged m
  -- Même ordre qu'explore_needs : ceux qui rejoignent une compétence d'abord, puis les plus récents.
  ORDER BY coalesce(m.match_score, 0) >= 0.36 DESC,
           CASE WHEN coalesce(m.match_score, 0) >= 0.36 THEN m.match_score END DESC NULLS LAST,
           m.created_at DESC
  LIMIT LEAST(GREATEST(p_limit, 1), 100) OFFSET GREATEST(p_offset, 0);
$$;

CREATE OR REPLACE FUNCTION public.explore_open_needs_territories()
RETURNS TABLE (territory_id uuid, name text, level text, need_count bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH quest_counts AS (
    SELECT x.territory_id, x.need_count FROM public.explore_needs_territories() x
  ),
  open_jobs AS (
    SELECT jp.id, jt.territory_id
    FROM public.job_positions jp
    JOIN public.job_position_territories jt ON jt.job_position_id = jp.id
    LEFT JOIN public.companies co ON co.id = jp.company_id AND coalesce(co.is_deleted, false) = false
    WHERE jp.is_active = true AND (jp.company_id IS NULL OR co.id IS NOT NULL)
  ),
  rolled AS (
    SELECT j.id, j.territory_id FROM open_jobs j
    UNION
    SELECT j.id, tc.ancestor_id FROM open_jobs j JOIN public.territory_closure tc ON tc.descendant_id = j.territory_id
  ),
  job_counts AS (
    SELECT r.territory_id, count(DISTINCT r.id) AS need_count FROM rolled r GROUP BY r.territory_id
  ),
  ids AS (
    SELECT q.territory_id FROM quest_counts q UNION SELECT j.territory_id FROM job_counts j
  )
  SELECT t.id, t.name, t.level::text,
         coalesce((SELECT q.need_count FROM quest_counts q WHERE q.territory_id = t.id), 0)
           + coalesce((SELECT j.need_count FROM job_counts j WHERE j.territory_id = t.id), 0) AS need_count
  FROM ids JOIN public.territories t ON t.id = ids.territory_id
  WHERE coalesce(t.is_deleted, false) = false AND t.level::text NOT IN ('GLOBAL', 'CONTINENT')
  ORDER BY 4 DESC, t.name
  LIMIT 300;
$$;

REVOKE ALL ON FUNCTION public.explore_open_needs(text, uuid, text, text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.explore_open_needs(text, uuid, text, text, integer, integer) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.explore_open_needs_territories() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.explore_open_needs_territories() TO anon, authenticated, service_role;

COMMENT ON FUNCTION public.explore_open_needs(text, uuid, text, text, integer, integer) IS
  'Explorer › Besoins : besoins ouverts des quêtes (explore_needs) et, dans « Tous les besoins », besoins sans quête (job_positions actives), avec les droits de la personne.';
