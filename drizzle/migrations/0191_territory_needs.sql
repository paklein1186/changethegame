-- Onglet « Besoins » d'un territoire (PA, 2026-12-15) : les besoins ouverts des quêtes rattachées au territoire et à
-- tout ce qu'il contient (même arbre que territory_highlights), pour qu'un acteur du territoire voie d'un coup d'œil
-- où il peut aider. Le Résumé en montre un aperçu (3 au plus) avec la même fonction.
--
-- Une seule requête, SECURITY INVOKER : les règles de lecture de la personne décident.
--   - quests : « Quest access: visible to its audience » (can_view_quest) ; une quête cachée n'apparaît jamais à qui
--     n'en est pas, donc ses besoins non plus ;
--   - quest_needs : « Quest access: needs » (le contenu de la quête, ou un besoin public sur sa face) ;
--   - guilds : une guilde supprimée reste cachée.
-- Besoins écrits seulement (quest_needs) : les besoins supposés par le moteur (need_suggestions, get_opportunities)
-- ne sont visibles qu'aux responsables et aux aidants, ils ne passent jamais par ici.
-- Montant : seulement le budget de mission de la quête, que sa page affiche déjà à tout lecteur.
--
-- Paramètres : p_category (GENERAL, SKILLS, FUNDING…), p_within (un sous-territoire : ce qu'il contient seulement),
-- tri par date, la plus récente d'abord. Réponse :
--   { total, needs: [...], categories: [{category, count}], areas: [{id, name, name_i18n, count}] }
-- categories et areas comptent tous les besoins du territoire (sans les filtres), pour proposer les filtres utiles ;
-- areas = les territoires directement contenus qui ont au moins un besoin.
-- Retour en arrière : supabase/rollbacks/20270119220000_territory_needs.sql.
CREATE OR REPLACE FUNCTION public.territory_needs(
  p_territory_id uuid,
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0,
  p_category text DEFAULT NULL,
  p_within uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH area AS (
    SELECT p_territory_id AS id
    UNION SELECT tc.descendant_id FROM public.territory_closure tc WHERE tc.ancestor_id = p_territory_id
  ),
  within_area AS (
    SELECT a.id FROM area a
    WHERE p_within IS NULL
       OR a.id = p_within
       OR EXISTS (SELECT 1 FROM public.territory_closure tc WHERE tc.ancestor_id = p_within AND tc.descendant_id = a.id)
  ),
  lim AS (
    SELECT LEAST(GREATEST(coalesce(p_limit, 20), 1), 50) AS n, GREATEST(coalesce(p_offset, 0), 0) AS o
  ),
  -- Rattachements visibles des quêtes au territoire (un rattachement masqué ne compte pas).
  links AS (
    SELECT qt.quest_id, qt.territory_id, coalesce(qt.is_primary, false) AS is_primary
    FROM public.quest_territories qt
    WHERE qt.territory_id IN (SELECT id FROM area) AND NOT coalesce(qt.is_hidden, false)
  ),
  base AS (
    SELECT n.id, n.title, left(nullif(btrim(coalesce(n.description, '')), ''), 280) AS description,
           upper(coalesce(nullif(btrim(n.category), ''), 'GENERAL')) AS category, n.created_at,
           q.id AS quest_id, q.title AS quest_title, q.guild_id, q.mission_budget_min, q.mission_budget_max
    FROM public.quest_needs n
    JOIN public.quests q ON q.id = n.quest_id
    WHERE upper(coalesce(n.status, 'OPEN')) IN ('OPEN', 'ACTIVE', 'IN_PROGRESS')
      AND NOT q.is_deleted AND NOT coalesce(q.is_draft, false)
      AND q.status::text NOT IN ('COMPLETED', 'CANCELLED', 'DRAFT')
      AND EXISTS (SELECT 1 FROM links l WHERE l.quest_id = q.id)
  ),
  filtered AS (
    SELECT b.* FROM base b
    WHERE (p_category IS NULL OR b.category = upper(p_category))
      AND (p_within IS NULL OR EXISTS (SELECT 1 FROM links l WHERE l.quest_id = b.quest_id AND l.territory_id IN (SELECT id FROM within_area)))
  ),
  page AS (
    SELECT f.* FROM filtered f
    ORDER BY f.created_at DESC, f.id
    LIMIT (SELECT n FROM lim) OFFSET (SELECT o FROM lim)
  ),
  children AS (
    SELECT t.id, t.name, t.name_i18n FROM public.territories t
    WHERE t.parent_id = p_territory_id AND NOT coalesce(t.is_deleted, false)
  ),
  need_children AS (
    SELECT DISTINCT b.id AS need_id, c.id AS child_id
    FROM base b
    JOIN links l ON l.quest_id = b.quest_id
    JOIN children c ON c.id = l.territory_id
      OR EXISTS (SELECT 1 FROM public.territory_closure tc WHERE tc.ancestor_id = c.id AND tc.descendant_id = l.territory_id)
  )
  SELECT jsonb_build_object(
    'total', (SELECT count(*) FROM filtered),
    'needs', coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC, x.id) FROM (
        SELECT p.id, p.title, p.description, p.category, p.created_at,
               p.quest_id, p.quest_title, p.mission_budget_min, p.mission_budget_max,
               g.id AS guild_id, g.name AS guild_name, g.logo_url AS guild_logo_url,
               -- Le lieu le plus précis du besoin dans le territoire (rattachement principal d'abord).
               place.id AS territory_id, place.name AS territory_name, place.name_i18n AS territory_name_i18n
        FROM page p
        LEFT JOIN public.guilds g ON g.id = p.guild_id
        LEFT JOIN LATERAL (
          SELECT t.id, t.name, t.name_i18n
          FROM links l
          JOIN public.territories t ON t.id = l.territory_id
          WHERE l.quest_id = p.quest_id
          ORDER BY l.is_primary DESC,
                   coalesce((SELECT tc.depth FROM public.territory_closure tc
                             WHERE tc.ancestor_id = p_territory_id AND tc.descendant_id = t.id LIMIT 1), 0) DESC,
                   t.name
          LIMIT 1
        ) place ON true
      ) x), '[]'::jsonb),
    'categories', coalesce((SELECT jsonb_agg(jsonb_build_object('category', c.category, 'count', c.n) ORDER BY c.n DESC, c.category)
        FROM (SELECT b.category, count(*) AS n FROM base b GROUP BY b.category) c), '[]'::jsonb),
    'areas', coalesce((SELECT jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name, 'name_i18n', a.name_i18n, 'count', a.n) ORDER BY a.n DESC, a.name)
        FROM (SELECT c.id, c.name, c.name_i18n, count(*) AS n
              FROM need_children nc JOIN children c ON c.id = nc.child_id
              GROUP BY c.id, c.name, c.name_i18n) a), '[]'::jsonb)
  );
$$;

REVOKE ALL ON FUNCTION public.territory_needs(uuid, integer, integer, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.territory_needs(uuid, integer, integer, text, uuid) TO anon, authenticated, service_role;
