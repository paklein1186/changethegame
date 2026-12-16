-- Vue d'ensemble d'une thématique (demande de PA, 2026-12-16) : une carte qui recense ses acteurs, les guildes,
-- organisations et quêtes actives, les personnes actives et les stewards, présentés comme le résumé d'un territoire.
--
-- Une seule lecture, SECURITY INVOKER : les règles de lecture de la personne décident (une quête cachée reste cachée).
--   - guilds, organisations, quests : actifs d'abord, puis ceux qui ont une vraie présentation, même forme et même
--     classement que territory_highlights (20270117214500) ; une guilde sur invitation ne montre sa description qu'à
--     ses membres.
--   - places : pour la carte, les lieux de tous ces acteurs (actifs ou non). Un acteur placé à la fois dans une ville,
--     sa région et son pays ne compte que dans la ville ; un continent ou le monde n'est pas un lieu sur une carte.
--   - counts : totaux, dont `unplaced`, les acteurs sans lieu précis, pour que l'écran dise ce que la carte omet.
--   - stewards : les stewards de la thématique dont la nomination court encore, nom, photo et accroche.
--   - people : les personnes engagées dans une quête en cours de la thématique (observateurs exclus), seulement pour
--     une personne connectée : un visiteur ne reçoit que les stewards, comme sur un territoire.
-- Aucune donnée modifiée. Annulation : supabase/rollbacks/20270119390000_topic_overview.sql
CREATE OR REPLACE FUNCTION public.topic_overview(p_topic_id uuid, p_limit integer DEFAULT 6)
RETURNS jsonb
LANGUAGE sql STABLE SET search_path = public AS $$
  WITH lim AS (SELECT LEAST(GREATEST(coalesce(p_limit, 6), 1), 12) AS n),
  topic_guilds AS (
    SELECT g.id, g.name, g.logo_url, g.banner_url, g.description, g.join_policy::text AS join_policy, g.updated_at,
           (g.auto_created_by_agent_id IS NOT NULL OR g.claim_origin_company_id IS NOT NULL) AND g.claimed_at IS NULL AS awaiting_claim
    FROM public.guilds g
    WHERE g.id IN (SELECT gt.guild_id FROM public.guild_topics gt WHERE gt.topic_id = p_topic_id)
      AND NOT g.is_deleted AND NOT coalesce(g.is_draft, false)
  ),
  topic_companies AS (
    SELECT c.id, c.name, c.logo_url, c.banner_url, c.updated_at, coalesce(c.awaiting_claim, false) AS awaiting_claim,
           coalesce(nullif(btrim(coalesce(c.description, '')), ''), c.mission_statement) AS description
    FROM public.companies c
    WHERE c.id IN (SELECT ct.company_id FROM public.company_topics ct WHERE ct.topic_id = p_topic_id)
      AND NOT coalesce(c.is_deleted, false)
  ),
  -- Quêtes en cours de la thématique, et celles de ses guildes et organisations (pour dire lesquelles sont actives).
  live_quests AS MATERIALIZED (
    SELECT q.id, q.title, q.description, q.status::text AS status, q.cover_image_url, q.guild_id, q.company_id, q.updated_at,
           EXISTS (SELECT 1 FROM public.quest_topics qt WHERE qt.quest_id = q.id AND qt.topic_id = p_topic_id) AS in_topic
    FROM public.quests q
    WHERE NOT q.is_deleted AND NOT coalesce(q.is_draft, false)
      AND q.status::text NOT IN ('COMPLETED', 'CANCELLED', 'DRAFT')
      AND (q.id IN (SELECT qt.quest_id FROM public.quest_topics qt WHERE qt.topic_id = p_topic_id)
        OR q.guild_id IN (SELECT id FROM topic_guilds)
        OR q.company_id IN (SELECT id FROM topic_companies))
  ),
  quest_scores AS MATERIALIZED (
    SELECT lq.*,
           nullif(btrim(regexp_replace(coalesce(lq.description, ''), 'Fiche en cours de complétion sur [^\n]*', '', 'g')), '') AS clean_description,
           nullif(btrim(coalesce(lq.cover_image_url, '')), '') AS image,
           (SELECT count(*) FROM public.quest_updates u
             WHERE u.quest_id = lq.id AND NOT coalesce(u.is_deleted, false) AND u.created_at > now() - interval '90 days')::int AS updates,
           (SELECT count(*) FROM public.quest_participants p WHERE p.quest_id = lq.id)::int AS participants,
           (SELECT count(*) FROM public.quest_needs n
             WHERE n.quest_id = lq.id AND upper(coalesce(n.status, 'OPEN')) IN ('OPEN', 'ACTIVE', 'IN_PROGRESS'))::int AS open_needs
    FROM live_quests lq
  ),
  quest_rows AS (
    SELECT qs.*, qs.updates + qs.participants + qs.open_needs > 0 AS active,
           qs.updates * 3 + qs.participants * 2 + qs.open_needs AS score
    FROM quest_scores qs WHERE qs.in_topic
  ),
  guild_rows AS (
    SELECT x.*, x.quests + x.updates > 0 AS active, x.quests * 3 + x.updates AS score,
           CASE WHEN x.join_policy IS DISTINCT FROM 'INVITE_ONLY'
                  OR EXISTS (SELECT 1 FROM public.guild_members m WHERE m.guild_id = x.id AND m.user_id = auth.uid())
                THEN x.clean_description END AS shown_description
    FROM (
      SELECT tg.*,
             nullif(btrim(regexp_replace(coalesce(tg.description, ''), 'Fiche en cours de complétion sur [^\n]*', '', 'g')), '') AS clean_description,
             CASE WHEN tg.logo_url ~* 'api\.dicebear\.com' THEN NULL ELSE nullif(btrim(coalesce(tg.logo_url, '')), '') END AS logo,
             nullif(btrim(coalesce(tg.banner_url, '')), '') AS banner,
             (SELECT count(*) FROM quest_scores q WHERE q.guild_id = tg.id)::int AS quests,
             (SELECT coalesce(sum(q.updates), 0) FROM quest_scores q WHERE q.guild_id = tg.id)::int AS updates
      FROM topic_guilds tg
    ) x
  ),
  company_rows AS (
    SELECT x.*, x.quests + x.updates > 0 AS active, x.quests * 3 + x.updates AS score
    FROM (
      SELECT tc.*,
             nullif(btrim(coalesce(tc.description, '')), '') AS clean_description,
             CASE WHEN tc.logo_url ~* 'api\.dicebear\.com' THEN NULL ELSE nullif(btrim(coalesce(tc.logo_url, '')), '') END AS logo,
             nullif(btrim(coalesce(tc.banner_url, '')), '') AS banner,
             (SELECT count(*) FROM quest_scores q WHERE q.company_id = tc.id)::int AS quests,
             (SELECT coalesce(sum(q.updates), 0) FROM quest_scores q WHERE q.company_id = tc.id)::int AS updates
      FROM topic_companies tc
    ) x
  ),
  -- Carte : chaque acteur, à ses lieux les plus précis.
  actor_places AS (
    SELECT 'guild' AS kind, tg.id, tg.name, gt.territory_id
      FROM topic_guilds tg JOIN public.guild_territories gt ON gt.guild_id = tg.id
    UNION
    SELECT 'organisation', tc.id, tc.name, ct.territory_id
      FROM topic_companies tc JOIN public.company_territories ct ON ct.company_id = tc.id
    UNION
    SELECT 'quest', lq.id, lq.title, qt.territory_id
      FROM live_quests lq JOIN public.quest_territories qt ON qt.quest_id = lq.id
      WHERE lq.in_topic AND NOT coalesce(qt.is_hidden, false)
  ),
  located AS MATERIALIZED (
    SELECT ap.kind, ap.id, ap.name, t.id AS territory_id, t.name AS territory_name, t.name_i18n, t.level::text AS level, t.slug,
           t.latitude, t.longitude
    FROM actor_places ap JOIN public.territories t ON t.id = ap.territory_id
    WHERE NOT coalesce(t.is_deleted, false) AND t.latitude IS NOT NULL AND t.longitude IS NOT NULL
      AND t.level::text NOT IN ('GLOBAL', 'CONTINENT')
  ),
  precise AS MATERIALIZED (
    SELECT l.* FROM located l
    WHERE NOT EXISTS (
      SELECT 1 FROM located finer JOIN public.territory_closure tc ON tc.descendant_id = finer.territory_id
      WHERE finer.kind = l.kind AND finer.id = l.id AND finer.territory_id <> l.territory_id AND tc.ancestor_id = l.territory_id)
  ),
  place_rows AS (
    SELECT territory_id AS id, territory_name AS name, name_i18n, level, slug, latitude, longitude, count(*)::int AS total,
           jsonb_agg(jsonb_build_object('kind', kind, 'id', id, 'name', name) ORDER BY kind, name) AS actors
    FROM precise GROUP BY territory_id, territory_name, name_i18n, level, slug, latitude, longitude
  ),
  steward_rows AS (
    SELECT p.user_id, p.name, p.avatar_url, p.headline, min(s.created_at) AS since
    FROM public.topic_stewards s JOIN public.profiles p ON p.user_id = s.user_id
    WHERE s.topic_id = p_topic_id AND (s.ends_at IS NULL OR s.ends_at > now()) AND NOT coalesce(p.is_agent, false)
    GROUP BY p.user_id, p.name, p.avatar_url, p.headline
  ),
  people_rows AS (
    SELECT p.user_id, p.name, p.avatar_url, p.headline, count(DISTINCT qp.quest_id)::int AS quests
    FROM public.quest_participants qp
    JOIN live_quests lq ON lq.id = qp.quest_id AND lq.in_topic
    JOIN public.profiles p ON p.user_id = qp.user_id
    WHERE auth.uid() IS NOT NULL AND NOT coalesce(p.is_agent, false) AND nullif(btrim(coalesce(p.name, '')), '') IS NOT NULL
      AND qp.status IN ('ACCEPTED', 'ACTIVE') AND (qp.ends_at IS NULL OR qp.ends_at > now())
      AND qp.access_level IS DISTINCT FROM 'suivi'
      AND p.user_id NOT IN (SELECT user_id FROM steward_rows)
    GROUP BY p.user_id, p.name, p.avatar_url, p.headline
  )
  SELECT jsonb_build_object(
    'guilds', coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (
        SELECT id, name, logo AS logo_url, banner AS banner_url, left(shown_description, 280) AS description,
               quests, updates, active, awaiting_claim
        FROM guild_rows
        WHERE active OR clean_description IS NOT NULL OR logo IS NOT NULL OR banner IS NOT NULL
        ORDER BY active DESC, score DESC, (clean_description IS NOT NULL AND coalesce(logo, banner) IS NOT NULL) DESC,
                 updated_at DESC NULLS LAST, name
        LIMIT (SELECT n FROM lim)) x), '[]'::jsonb),
    'organisations', coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (
        SELECT id, name, logo AS logo_url, banner AS banner_url, left(clean_description, 280) AS description,
               quests, updates, active, awaiting_claim
        FROM company_rows
        WHERE active OR clean_description IS NOT NULL OR logo IS NOT NULL OR banner IS NOT NULL
        ORDER BY active DESC, score DESC, (clean_description IS NOT NULL AND coalesce(logo, banner) IS NOT NULL) DESC,
                 updated_at DESC NULLS LAST, name
        LIMIT (SELECT n FROM lim)) x), '[]'::jsonb),
    'quests', coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (
        SELECT qr.id, qr.title, left(qr.clean_description, 220) AS description, qr.status, qr.image AS cover_image_url,
               qr.updates, qr.participants, qr.open_needs, qr.active,
               (SELECT g.name FROM public.guilds g WHERE g.id = qr.guild_id) AS guild_name
        FROM quest_rows qr
        WHERE qr.active OR qr.clean_description IS NOT NULL OR qr.image IS NOT NULL
        ORDER BY qr.active DESC, qr.score DESC, (qr.clean_description IS NOT NULL AND qr.image IS NOT NULL) DESC,
                 qr.updated_at DESC NULLS LAST, qr.title
        LIMIT (SELECT n FROM lim)) x), '[]'::jsonb),
    'places', coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.total DESC, x.name) FROM place_rows x), '[]'::jsonb),
    'stewards', coalesce((SELECT jsonb_agg(jsonb_build_object('user_id', user_id, 'name', name, 'avatar_url', avatar_url,
        'headline', headline) ORDER BY since, name) FROM steward_rows), '[]'::jsonb),
    'people', coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (
        SELECT * FROM people_rows ORDER BY quests DESC, name LIMIT 2 * (SELECT n FROM lim)) x), '[]'::jsonb),
    'counts', jsonb_build_object(
      'guilds', (SELECT count(*) FROM topic_guilds),
      'organisations', (SELECT count(*) FROM topic_companies),
      'quests', (SELECT count(*) FROM live_quests WHERE in_topic),
      'people', (SELECT count(*) FROM people_rows),
      'unplaced', (SELECT count(*) FROM topic_guilds) + (SELECT count(*) FROM topic_companies)
        + (SELECT count(*) FROM live_quests WHERE in_topic) - (SELECT count(DISTINCT (kind, id)) FROM precise))
  );
$$;
REVOKE ALL ON FUNCTION public.topic_overview(uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.topic_overview(uuid, integer) TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
