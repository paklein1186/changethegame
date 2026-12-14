-- Résumé d'un territoire : ce qui vit d'abord, puis ce qui mérite d'être mentionné (PA, 2026-12-14).
-- À Cambridge, la fiche importée « u-school for Transformation » figurait dans l'onglet Guildes mais pas dans le
-- Résumé, qui ne gardait que les éléments actifs (20270114110000). Chaque section garde désormais les éléments
-- actifs en tête, classés comme avant, puis complète jusqu'à la limite avec des éléments probants sans activité :
-- une description réelle (pas un blanc, pas la phrase « Fiche en cours de complétion… » d'une ancienne
-- synchronisation) ou une vraie image (logo, couverture, photo ; un logo dicebear n'en est pas une). Un élément
-- sans activité, sans description et sans image n'apparaît jamais : un grand territoire (Wallonie) n'est pas
-- rempli de coquilles vides, et les éléments probants ne prennent que les places laissées libres.
--   - Nouvelle section « organisations » (companies rattachées au territoire par company_territories), fiches
--     en attente de gestionnaire (awaiting_claim) comprises ; active = au moins une quête en cours rattachée.
--   - Chaque élément porte `active`, et les guildes et organisations `awaiting_claim` : fiche importée par un
--     agent que personne n'a revendiquée (auto_created_by_agent_id sans claimed_at), ou companies.awaiting_claim.
--   - La description d'une guilde sur invitation n'est rendue qu'à ses membres (guildDescriptionIsPublic).
-- Toujours une seule requête, SECURITY INVOKER : les règles de lecture de la personne décident (une quête cachée
-- reste cachée). Retour en arrière : supabase/rollbacks/20270117214500_territory_highlights_notable.sql.
CREATE OR REPLACE FUNCTION public.territory_highlights(p_territory_id uuid, p_limit integer DEFAULT 6)
RETURNS jsonb
LANGUAGE sql STABLE SET search_path = public AS $$
  WITH area AS (
    SELECT p_territory_id AS id
    UNION SELECT tc.descendant_id FROM public.territory_closure tc WHERE tc.ancestor_id = p_territory_id
  ),
  lim AS (SELECT LEAST(GREATEST(coalesce(p_limit, 6), 1), 12) AS n),
  live_quests AS (
    SELECT q.id, q.title, q.description, q.status::text AS status, q.cover_image_url, q.guild_id, q.company_id, q.updated_at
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
           nullif(btrim(regexp_replace(coalesce(aq.description, ''), 'Fiche en cours de complétion sur [^\n]*', '', 'g')), '') AS clean_description,
           nullif(btrim(coalesce(aq.cover_image_url, '')), '') AS image,
           (SELECT count(*) FROM public.quest_updates u
             WHERE u.quest_id = aq.id AND NOT coalesce(u.is_deleted, false) AND u.created_at > now() - interval '90 days')::int AS updates,
           (SELECT count(*) FROM public.quest_participants p WHERE p.quest_id = aq.id)::int AS participants,
           (SELECT count(*) FROM public.quest_needs n
             WHERE n.quest_id = aq.id AND upper(coalesce(n.status, 'OPEN')) IN ('OPEN', 'ACTIVE', 'IN_PROGRESS'))::int AS open_needs
    FROM area_quests aq
  ),
  quest_rows AS (
    SELECT qs.*, qs.updates + qs.participants + qs.open_needs > 0 AS active,
           qs.updates * 3 + qs.participants * 2 + qs.open_needs AS score
    FROM quest_scores qs
  ),
  area_guilds AS (
    SELECT DISTINCT g.id, g.name, g.logo_url, g.banner_url, g.description, g.join_policy::text AS join_policy,
           g.auto_created_by_agent_id IS NOT NULL AND g.claimed_at IS NULL AS awaiting_claim, g.updated_at
    FROM public.guild_territories gt
    JOIN public.guilds g ON g.id = gt.guild_id
    WHERE gt.territory_id IN (SELECT id FROM area) AND NOT g.is_deleted AND NOT coalesce(g.is_draft, false)
  ),
  guild_scores AS (
    SELECT ag.*,
           nullif(btrim(regexp_replace(coalesce(ag.description, ''), 'Fiche en cours de complétion sur [^\n]*', '', 'g')), '') AS clean_description,
           CASE WHEN ag.logo_url ~* 'api\.dicebear\.com' THEN NULL ELSE nullif(btrim(coalesce(ag.logo_url, '')), '') END AS logo,
           nullif(btrim(coalesce(ag.banner_url, '')), '') AS banner,
           (SELECT count(*) FROM live_quests lq WHERE lq.guild_id = ag.id)::int AS quests,
           (SELECT count(*) FROM public.quest_updates u JOIN live_quests lq ON lq.id = u.quest_id
             WHERE lq.guild_id = ag.id AND NOT coalesce(u.is_deleted, false) AND u.created_at > now() - interval '90 days')::int AS updates
    FROM area_guilds ag
  ),
  guild_rows AS (
    SELECT gs.*, gs.quests + gs.updates > 0 AS active, gs.quests * 3 + gs.updates AS score,
           -- Une guilde sur invitation ne se présente qu'à ses membres.
           CASE WHEN gs.join_policy IS DISTINCT FROM 'INVITE_ONLY'
                  OR EXISTS (SELECT 1 FROM public.guild_members m WHERE m.guild_id = gs.id AND m.user_id = auth.uid())
                THEN gs.clean_description END AS shown_description
    FROM guild_scores gs
  ),
  area_companies AS (
    SELECT DISTINCT c.id, c.name, c.logo_url, c.banner_url,
           coalesce(nullif(btrim(coalesce(c.description, '')), ''), c.mission_statement) AS description,
           coalesce(c.awaiting_claim, false) AS awaiting_claim, c.updated_at
    FROM public.company_territories ct
    JOIN public.companies c ON c.id = ct.company_id
    WHERE ct.territory_id IN (SELECT id FROM area) AND NOT coalesce(c.is_deleted, false)
  ),
  company_rows AS (
    SELECT x.*, x.quests + x.updates > 0 AS active, x.quests * 3 + x.updates AS score
    FROM (
      SELECT ac.*,
             nullif(btrim(coalesce(ac.description, '')), '') AS clean_description,
             CASE WHEN ac.logo_url ~* 'api\.dicebear\.com' THEN NULL ELSE nullif(btrim(coalesce(ac.logo_url, '')), '') END AS logo,
             nullif(btrim(coalesce(ac.banner_url, '')), '') AS banner,
             (SELECT count(*) FROM live_quests lq WHERE lq.company_id = ac.id)::int AS quests,
             (SELECT count(*) FROM public.quest_updates u JOIN live_quests lq ON lq.id = u.quest_id
               WHERE lq.company_id = ac.id AND NOT coalesce(u.is_deleted, false) AND u.created_at > now() - interval '90 days')::int AS updates
      FROM area_companies ac
    ) x
  ),
  area_systems AS (
    SELECT ns.id, ns.name, ns.picture_url, ns.system_type::text AS system_type, ns.description
    FROM public.natural_systems ns
    WHERE NOT ns.is_deleted
      AND (ns.territory_id IN (SELECT id FROM area)
        OR EXISTS (SELECT 1 FROM public.natural_system_links l
                   WHERE l.natural_system_id = ns.id AND l.linked_type = 'territory' AND l.linked_id IN (SELECT id FROM area)))
  ),
  system_rows AS (
    SELECT x.*, x.quests + x.allies > 0 AS active, x.quests * 2 + x.allies AS score
    FROM (
      SELECT s.*,
             nullif(btrim(coalesce(s.description, '')), '') AS clean_description,
             nullif(btrim(coalesce(s.picture_url, '')), '') AS image,
             (SELECT count(*) FROM public.natural_system_links l WHERE l.natural_system_id = s.id AND l.linked_type = 'quest')::int AS quests,
             (SELECT count(*) FROM public.natural_system_links l WHERE l.natural_system_id = s.id AND l.linked_type IN ('entity', 'user'))::int AS allies
      FROM area_systems s
    ) x
  )
  -- Dans chaque section : actifs d'abord, classés comme avant (score, puis même départage) ; puis probants, ceux qui ont
  -- description et image d'abord, puis les plus récents (par nom pour les systèmes naturels, qui n'ont pas de date).
  SELECT jsonb_build_object(
    'guilds', coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (
        SELECT id, name, logo AS logo_url, banner AS banner_url, left(shown_description, 280) AS description,
               quests, updates, active, awaiting_claim
        FROM guild_rows
        WHERE active OR clean_description IS NOT NULL OR logo IS NOT NULL OR banner IS NOT NULL
        ORDER BY active DESC, score DESC, (NOT active AND clean_description IS NOT NULL AND coalesce(logo, banner) IS NOT NULL) DESC,
                 updated_at DESC NULLS LAST, name
        LIMIT (SELECT n FROM lim)) x), '[]'::jsonb),
    'organisations', coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (
        SELECT id, name, logo AS logo_url, banner AS banner_url, left(clean_description, 280) AS description,
               quests, updates, active, awaiting_claim
        FROM company_rows
        WHERE active OR clean_description IS NOT NULL OR logo IS NOT NULL OR banner IS NOT NULL
        ORDER BY active DESC, score DESC, (NOT active AND clean_description IS NOT NULL AND coalesce(logo, banner) IS NOT NULL) DESC,
                 updated_at DESC NULLS LAST, name
        LIMIT (SELECT n FROM lim)) x), '[]'::jsonb),
    'quests', coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (
        SELECT qr.id, qr.title, left(qr.clean_description, 220) AS description, qr.status, qr.image AS cover_image_url,
               qr.updates, qr.participants, qr.open_needs, qr.active,
               (SELECT g.name FROM public.guilds g WHERE g.id = qr.guild_id) AS guild_name
        FROM quest_rows qr
        WHERE qr.active OR qr.clean_description IS NOT NULL OR qr.image IS NOT NULL
        ORDER BY qr.active DESC, qr.score DESC, (NOT qr.active AND qr.clean_description IS NOT NULL AND qr.image IS NOT NULL) DESC,
                 qr.updated_at DESC NULLS LAST, qr.title
        LIMIT (SELECT n FROM lim)) x), '[]'::jsonb),
    'natural_systems', coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (
        SELECT id, name, image AS picture_url, system_type, left(clean_description, 160) AS description, quests, allies, active
        FROM system_rows
        WHERE active OR clean_description IS NOT NULL OR image IS NOT NULL
        ORDER BY active DESC, score DESC, (NOT active AND clean_description IS NOT NULL AND image IS NOT NULL) DESC, name
        LIMIT (SELECT n FROM lim)) x), '[]'::jsonb)
  );
$$;
REVOKE ALL ON FUNCTION public.territory_highlights(uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.territory_highlights(uuid, integer) TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
