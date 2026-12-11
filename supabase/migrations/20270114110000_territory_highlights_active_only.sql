-- Résumé d'un territoire : n'afficher que ce qui vit vraiment.
-- Sur la Wallonie, 4 des 6 « guildes les plus actives » n'avaient ni quête en cours ni nouvelle :
-- elles remplissaient la liste faute de mieux. Une guilde, une quête ou un système naturel n'y figure
-- désormais que s'il a au moins un signal (quête en cours, nouvelle récente, participant, besoin
-- ouvert, quête ou allié rattaché) ; une section sans rien à montrer disparaît de la page.
-- Le reste de 20270108100000_territory_highlights.sql est inchangé.
CREATE OR REPLACE FUNCTION public.territory_highlights(p_territory_id uuid, p_limit integer DEFAULT 6)
RETURNS jsonb
LANGUAGE sql STABLE SET search_path = public AS $$
  WITH area AS (
    SELECT p_territory_id AS id
    UNION SELECT tc.descendant_id FROM public.territory_closure tc WHERE tc.ancestor_id = p_territory_id
  ),
  lim AS (SELECT LEAST(GREATEST(coalesce(p_limit, 6), 1), 12) AS n),
  live_quests AS (
    SELECT q.id, q.title, q.description, q.status::text AS status, q.cover_image_url, q.guild_id, q.updated_at
    FROM public.quests q
    WHERE NOT q.is_deleted AND NOT coalesce(q.is_draft, false)
      AND q.status::text NOT IN ('COMPLETED', 'CANCELLED', 'DRAFT')
  ),
  area_quests AS (
    SELECT DISTINCT lq.* FROM live_quests lq
    JOIN public.quest_territories qt ON qt.quest_id = lq.id
    WHERE qt.territory_id IN (SELECT id FROM area) AND NOT coalesce(qt.is_hidden, false)
  ),
  quest_scores AS (
    SELECT aq.*,
           (SELECT count(*) FROM public.quest_updates u
             WHERE u.quest_id = aq.id AND NOT coalesce(u.is_deleted, false) AND u.created_at > now() - interval '90 days')::int AS updates,
           (SELECT count(*) FROM public.quest_participants p WHERE p.quest_id = aq.id)::int AS participants,
           (SELECT count(*) FROM public.quest_needs n
             WHERE n.quest_id = aq.id AND upper(coalesce(n.status, 'OPEN')) IN ('OPEN', 'ACTIVE', 'IN_PROGRESS'))::int AS open_needs
    FROM area_quests aq
  ),
  area_guilds AS (
    SELECT DISTINCT g.id, g.name, g.logo_url, g.description, g.updated_at
    FROM public.guild_territories gt
    JOIN public.guilds g ON g.id = gt.guild_id
    WHERE gt.territory_id IN (SELECT id FROM area) AND NOT g.is_deleted AND NOT coalesce(g.is_draft, false)
  ),
  guild_scores AS (
    SELECT ag.*,
           (SELECT count(*) FROM live_quests lq WHERE lq.guild_id = ag.id)::int AS quests,
           (SELECT count(*) FROM public.quest_updates u JOIN live_quests lq ON lq.id = u.quest_id
             WHERE lq.guild_id = ag.id AND NOT coalesce(u.is_deleted, false) AND u.created_at > now() - interval '90 days')::int AS updates
    FROM area_guilds ag
  ),
  area_systems AS (
    SELECT ns.id, ns.name, ns.picture_url, ns.system_type::text AS system_type, ns.description
    FROM public.natural_systems ns
    WHERE NOT ns.is_deleted
      AND (ns.territory_id IN (SELECT id FROM area)
        OR EXISTS (SELECT 1 FROM public.natural_system_links l
                   WHERE l.natural_system_id = ns.id AND l.linked_type = 'territory' AND l.linked_id IN (SELECT id FROM area)))
  ),
  system_scores AS (
    SELECT s.*,
           (SELECT count(*) FROM public.natural_system_links l WHERE l.natural_system_id = s.id AND l.linked_type = 'quest')::int AS quests,
           (SELECT count(*) FROM public.natural_system_links l WHERE l.natural_system_id = s.id AND l.linked_type IN ('entity', 'user'))::int AS allies
    FROM area_systems s
  )
  SELECT jsonb_build_object(
    'guilds', coalesce((SELECT jsonb_agg(to_jsonb(x) - 'score') FROM (
        SELECT id, name, logo_url, left(description, 280) AS description, quests, updates, quests * 3 + updates AS score
        FROM guild_scores WHERE quests + updates > 0 ORDER BY quests * 3 + updates DESC, updated_at DESC NULLS LAST LIMIT (SELECT n FROM lim)) x), '[]'::jsonb),
    'quests', coalesce((SELECT jsonb_agg(to_jsonb(x) - 'score') FROM (
        SELECT qs.id, qs.title, left(qs.description, 220) AS description, qs.status, qs.cover_image_url,
               qs.updates, qs.participants, qs.open_needs,
               (SELECT g.name FROM public.guilds g WHERE g.id = qs.guild_id) AS guild_name,
               qs.updates * 3 + qs.participants * 2 + qs.open_needs AS score
        FROM quest_scores qs WHERE qs.updates + qs.participants + qs.open_needs > 0 ORDER BY qs.updates * 3 + qs.participants * 2 + qs.open_needs DESC, qs.updated_at DESC NULLS LAST
        LIMIT (SELECT n FROM lim)) x), '[]'::jsonb),
    'natural_systems', coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (
        SELECT id, name, picture_url, system_type, left(description, 160) AS description, quests, allies
        FROM system_scores WHERE quests + allies > 0 ORDER BY quests * 2 + allies DESC, name LIMIT (SELECT n FROM lim)) x), '[]'::jsonb)
  );
$$;
REVOKE ALL ON FUNCTION public.territory_highlights(uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.territory_highlights(uuid, integer) TO anon, authenticated, service_role;
