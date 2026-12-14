-- « Inspirations » sur la home (PA, 2026-12-13) : des quêtes et des guildes proches des siennes, dont on ne fait pas
-- partie (ni créateur, ni participant, ni membre, ni abonné, ni quête d'une de ses guildes), actives ces 90 derniers
-- jours. Proches parce qu'elles partagent ses thématiques, font appel à ses compétences, cherchent les mêmes
-- compétences que ses quêtes, ou disposent de ressources qui manquent à ses quêtes.
--
-- Deux fonctions :
-- - inspiration_engine_signals() (SECURITY DEFINER) lit les tables du moteur (opportunity_needs, opportunity_matches,
--   vecteurs), fermées aux comptes, pour la personne qui appelle seulement. Elle ne rend que des ids de quêtes et des
--   libellés que cette personne peut déjà lire : ses propres compétences, les besoins écrits et publics d'une quête
--   qu'elle peut ouvrir (can_access_quest), les ressources d'une telle quête. Jamais un besoin supposé.
-- - my_inspirations() (SECURITY INVOKER) lit quêtes, guildes et thèmes avec les droits de la personne : une quête ou
--   une guilde qu'elle ne voit pas n'apparaît pas, quel que soit le signal. Les guildes sur invitation sont écartées,
--   comme leur description (guildDescriptionIsPublic).
-- Annulation : supabase/rollbacks/20270116200000_my_inspirations.sql.

CREATE OR REPLACE FUNCTION public.inspiration_engine_signals()
RETURNS TABLE (quest_id uuid, reason text, label text, strength numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH me AS (SELECT auth.uid() AS uid),
  my_quests AS (
    SELECT q.id FROM quests q, me WHERE q.created_by_user_id = me.uid AND NOT coalesce(q.is_deleted, false)
    UNION
    SELECT p.quest_id FROM quest_participants p, me WHERE p.user_id = me.uid AND p.quest_id IS NOT NULL
  ),
  -- Les besoins écrits de ses quêtes (au plus 40), avec leur vecteur.
  my_needs AS (
    SELECT n.id, n.embedding FROM opportunity_needs n
    WHERE n.quest_id IN (SELECT id FROM my_quests) AND n.source = 'quest_need' AND n.embedding IS NOT NULL
    ORDER BY n.updated_at DESC LIMIT 40
  ),
  -- 1. Ses compétences : les correspondances que le moteur a déjà trouvées entre ses capacités et un besoin écrit.
  skills AS (
    SELECT m.quest_id, 'my_skills'::text AS reason, c.label, max(m.score) AS strength
    FROM opportunity_matches m
    JOIN capabilities c ON c.id = m.capability_id
    JOIN opportunity_needs n ON n.id = m.need_id AND n.source = 'quest_need'
    JOIN quest_needs qn ON qn.id = n.source_id AND coalesce(qn.is_public, true) AND upper(coalesce(qn.status, 'OPEN')) = 'OPEN'
    CROSS JOIN me
    WHERE c.owner_type = 'profile' AND c.owner_id = me.uid AND c.status <> 'dismissed'
      AND m.quest_id NOT IN (SELECT id FROM my_quests)
      AND NOT EXISTS (SELECT 1 FROM opportunity_feedback f WHERE f.match_id = m.id AND f.user_id = me.uid AND f.verdict = 'not_relevant')
    GROUP BY m.quest_id, c.label
  ),
  -- 2. Les mêmes compétences recherchées : un besoin écrit et public d'une autre quête, proche d'un besoin de ses quêtes.
  same_needs AS (
    SELECT o.quest_id, 'same_needs'::text AS reason, o.label, max(o.similarity) AS strength
    FROM my_needs mn
    CROSS JOIN LATERAL (
      SELECT x.quest_id, x.label, x.source_id, 1 - (x.embedding <=> mn.embedding) AS similarity
      FROM opportunity_needs x
      WHERE x.source = 'quest_need' AND x.embedding IS NOT NULL AND x.quest_id NOT IN (SELECT id FROM my_quests)
      ORDER BY x.embedding <=> mn.embedding
      LIMIT 8
    ) o
    JOIN quest_needs qn ON qn.id = o.source_id AND coalesce(qn.is_public, true) AND upper(coalesce(qn.status, 'OPEN')) = 'OPEN'
    WHERE o.similarity >= 0.6
    GROUP BY o.quest_id, o.label
  ),
  -- 3. Des ressources qui lui manquent : une ressource d'une autre quête, proche d'un besoin de ses quêtes.
  resources AS (
    SELECT r.quest_id, 'resources'::text AS reason, r.title AS label, max(1 - (c.embedding <=> mn.embedding)) AS strength
    FROM quest_resources r
    JOIN capabilities c ON c.id = r.capability_id AND c.embedding IS NOT NULL
    CROSS JOIN my_needs mn
    WHERE r.quest_id NOT IN (SELECT id FROM my_quests) AND 1 - (c.embedding <=> mn.embedding) >= 0.5
    GROUP BY r.quest_id, r.title
  ),
  found AS (
    SELECT * FROM skills UNION ALL SELECT * FROM same_needs UNION ALL SELECT * FROM resources
  )
  SELECT f.quest_id, f.reason, f.label, f.strength
  FROM found f
  WHERE (SELECT uid FROM me) IS NOT NULL AND public.can_access_quest(f.quest_id)
$$;

REVOKE ALL ON FUNCTION public.inspiration_engine_signals() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.inspiration_engine_signals() TO authenticated;

CREATE OR REPLACE FUNCTION public.my_inspirations(p_limit integer DEFAULT 24)
RETURNS TABLE (kind text, id uuid, name text, picture text, description text, guild_name text,
  reasons jsonb, score numeric, last_active timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH me AS (SELECT auth.uid() AS uid),
  lim AS (SELECT LEAST(GREATEST(coalesce(p_limit, 24), 1), 48) AS n),
  my_guilds AS (
    SELECT m.guild_id AS id FROM guild_members m, me WHERE m.user_id = me.uid
    UNION SELECT g.id FROM guilds g, me WHERE g.created_by_user_id = me.uid
    -- follows.target_id est du texte : seuls les ids bien formés sont convertis, et jamais un NULL (NOT IN plus bas).
    UNION SELECT x.id FROM (SELECT CASE WHEN f.target_id ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN f.target_id::uuid END AS id
      FROM follows f, me WHERE f.follower_id = me.uid AND upper(f.target_type) = 'GUILD') x WHERE x.id IS NOT NULL
  ),
  my_quests AS (
    SELECT q.id FROM quests q, me WHERE q.created_by_user_id = me.uid
    UNION SELECT p.quest_id FROM quest_participants p, me WHERE p.user_id = me.uid AND p.quest_id IS NOT NULL
    UNION SELECT x.id FROM (SELECT CASE WHEN f.target_id ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN f.target_id::uuid END AS id
      FROM follows f, me WHERE f.follower_id = me.uid AND upper(f.target_type) = 'QUEST') x WHERE x.id IS NOT NULL
  ),
  -- Ses thématiques : centres d'intérêt de son profil, thèmes de ses quêtes et de ses guildes.
  my_topics AS (
    SELECT t.topic_id FROM user_topics t, me WHERE t.user_id = me.uid
    UNION SELECT qt.topic_id FROM quest_topics qt WHERE qt.quest_id IN (SELECT id FROM my_quests)
    UNION SELECT gt.topic_id FROM guild_topics gt WHERE gt.guild_id IN (SELECT id FROM my_guilds)
  ),
  signals AS (SELECT * FROM public.inspiration_engine_signals()),
  -- Candidates avant lecture des quêtes : thème partagé (les 200 qui en partagent le plus) ou signal du moteur.
  quest_candidates AS (
    SELECT c.quest_id FROM (
      SELECT qt.quest_id FROM quest_topics qt WHERE qt.topic_id IN (SELECT topic_id FROM my_topics)
      GROUP BY qt.quest_id ORDER BY count(*) DESC LIMIT 200
    ) c
    UNION SELECT s.quest_id FROM signals s
  ),
  live_quests AS (
    SELECT q.id, q.title, q.cover_image_url, q.description, q.guild_id, q.updated_at
    FROM quests q
    WHERE q.id IN (SELECT quest_id FROM quest_candidates)
      AND q.id NOT IN (SELECT id FROM my_quests)
      AND (q.guild_id IS NULL OR q.guild_id NOT IN (SELECT id FROM my_guilds))
      AND NOT coalesce(q.is_deleted, false) AND NOT coalesce(q.is_draft, false) AND q.closed_at IS NULL
      AND q.status::text NOT IN ('COMPLETED', 'CANCELLED', 'DRAFT', 'ARCHIVED')
  ),
  quest_activity AS (
    SELECT lq.*, GREATEST(lq.updated_at,
      (SELECT max(u.created_at) FROM quest_updates u WHERE u.quest_id = lq.id AND NOT coalesce(u.is_deleted, false)),
      (SELECT max(n.created_at) FROM quest_needs n WHERE n.quest_id = lq.id),
      (SELECT max(p.created_at) FROM quest_participants p WHERE p.quest_id = lq.id)) AS last_active
    FROM live_quests lq
  ),
  quest_rows AS (
    SELECT 'quest'::text AS kind, qa.id, qa.title AS name, qa.cover_image_url AS picture, left(qa.description, 220) AS description,
      (SELECT g.name FROM guilds g WHERE g.id = qa.guild_id) AS guild_name, qa.last_active,
      coalesce((SELECT jsonb_agg(t.name ORDER BY t.name) FROM quest_topics qt JOIN topics t ON t.id = qt.topic_id
        WHERE qt.quest_id = qa.id AND qt.topic_id IN (SELECT topic_id FROM my_topics) AND NOT coalesce(t.is_deleted, false)), '[]'::jsonb) AS themes,
      (SELECT jsonb_object_agg(r.reason, r.labels) FROM (
         SELECT s.reason, jsonb_agg(s.label ORDER BY s.strength DESC) AS labels FROM signals s WHERE s.quest_id = qa.id GROUP BY s.reason) r) AS engine
    FROM quest_activity qa
    WHERE qa.last_active > now() - interval '90 days'
  ),
  guild_candidates AS (
    SELECT gt.guild_id FROM guild_topics gt WHERE gt.topic_id IN (SELECT topic_id FROM my_topics)
    GROUP BY gt.guild_id ORDER BY count(*) DESC LIMIT 200
  ),
  live_guilds AS (
    SELECT g.id, g.name, g.logo_url, g.description, g.updated_at
    FROM guilds g
    WHERE g.id IN (SELECT guild_id FROM guild_candidates) AND g.id NOT IN (SELECT id FROM my_guilds)
      AND NOT coalesce(g.is_deleted, false) AND NOT coalesce(g.is_draft, false)
      AND g.join_policy::text <> 'INVITE_ONLY'
  ),
  guild_rows AS (
    SELECT 'guild'::text AS kind, lg.id, lg.name, lg.logo_url AS picture, left(lg.description, 220) AS description,
      NULL::text AS guild_name,
      GREATEST(lg.updated_at,
        (SELECT max(u.created_at) FROM quest_updates u JOIN quests q ON q.id = u.quest_id
          WHERE q.guild_id = lg.id AND NOT coalesce(u.is_deleted, false)),
        (SELECT max(f.created_at) FROM feed_posts f
          WHERE f.context_type = 'GUILD' AND f.context_id = lg.id AND NOT coalesce(f.is_deleted, false))) AS last_active,
      coalesce((SELECT jsonb_agg(t.name ORDER BY t.name) FROM guild_topics gt JOIN topics t ON t.id = gt.topic_id
        WHERE gt.guild_id = lg.id AND gt.topic_id IN (SELECT topic_id FROM my_topics) AND NOT coalesce(t.is_deleted, false)), '[]'::jsonb) AS themes,
      NULL::jsonb AS engine
    FROM live_guilds lg
  ),
  scored AS (
    SELECT r.*,
      jsonb_strip_nulls(jsonb_build_object(
        'themes', CASE WHEN jsonb_array_length(r.themes) > 0 THEN r.themes END,
        'my_skills', r.engine -> 'my_skills', 'same_needs', r.engine -> 'same_needs', 'resources', r.engine -> 'resources')) AS why,
      jsonb_array_length(r.themes)
        + 3 * coalesce(jsonb_array_length(r.engine -> 'my_skills'), 0)
        + 2 * coalesce(jsonb_array_length(r.engine -> 'same_needs'), 0)
        + 3 * coalesce(jsonb_array_length(r.engine -> 'resources'), 0) AS points
    FROM (SELECT * FROM quest_rows UNION ALL SELECT * FROM guild_rows WHERE last_active > now() - interval '90 days') r
  )
  SELECT s.kind, s.id, s.name, s.picture, s.description, s.guild_name, s.why, s.points::numeric, s.last_active
  FROM scored s
  WHERE (SELECT uid FROM me) IS NOT NULL AND s.why <> '{}'::jsonb
  ORDER BY s.points DESC, s.last_active DESC NULLS LAST
  LIMIT (SELECT n FROM lim)
$$;

REVOKE ALL ON FUNCTION public.my_inspirations(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_inspirations(integer) TO authenticated;
