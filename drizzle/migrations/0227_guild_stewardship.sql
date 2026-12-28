-- Fiches à reprendre : l'intendance (décisions de PA, 2026-12-28).
-- Un admin de la plateforme pousse beaucoup de guildes et de quêtes qu'il espère voir reprises par d'autres ; son rôle
-- d'utilisateur s'y mélangeait (accueil, parcours, rapprochements). Il peut désormais les tenir « en intendant » :
--   - Pi (un agent, repéré par platform_agents.key = 'pi', sans compte) devient l'agent d'origine de la guilde : elle est à revendiquer
--     comme une fiche importée (claim_auto_guild, decide_guild_claim, bandeau), et c'est l'intendant qui en décide ;
--   - l'intendant garde tous ses droits (ses veilles et son assistant continuent de l'alimenter), il reste créateur en
--     base, mais la guilde et ses quêtes sortent de ses vues personnelles (my_active_quests, my_guilds_activity,
--     my_journeys). « À traiter » les garde : les demandes qui l'attendent ont besoin d'une réponse ;
--   - le moteur le compte toujours dans l'équipe : on ne lui propose pas les besoins de ce qu'il tient (choix de PA) ;
--   - à la revendication acceptée, la personne devient créatrice de la guilde et de ses quêtes ; l'intendant redevient
--     simple membre (contributeur dans les quêtes).
-- Seuls les admins de la plateforme passent une guilde à Pi (release_guild_to_pi), et seulement une guilde qu'ils
-- administrent, sans adhésion ni siège payé en cours. restore_guild_from_pi la leur rend tant que personne ne l'a reprise.
-- Retour arrière : supabase/rollbacks/20270119590000_guild_stewardship.sql.

SET LOCAL lock_timeout = '5s';

-- Aucun verrou sur une table existante (première application refusée le 28/12, 55P03 : ALTER TABLE agents et la clé
-- étrangère vers guilds attendaient des tables très sollicitées). D'où une table à part pour repérer Pi, et pas de
-- clé étrangère : une guilde n'est jamais effacée (is_deleted), et l'agent Pi n'est supprimé par personne.
CREATE TABLE IF NOT EXISTS public.platform_agents (
  key text PRIMARY KEY,
  agent_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.platform_agents IS 'Agents de la plateforme (''pi'' : tient les fiches à reprendre). Lue par les fonctions seulement.';
ALTER TABLE public.platform_agents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.platform_agents FROM anon, authenticated;
GRANT ALL ON public.platform_agents TO service_role;

CREATE TABLE IF NOT EXISTS public.guild_stewardships (
  guild_id uuid PRIMARY KEY,
  steward_user_id uuid NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  -- Ce qu'était la fiche avant, pour la rendre telle quelle (restore_guild_from_pi).
  previous_agent_id uuid NULL,
  previous_claimed_at timestamptz NULL,
  previous_claimed_by uuid NULL
);
CREATE INDEX IF NOT EXISTS guild_stewardships_steward_idx ON public.guild_stewardships (steward_user_id);
COMMENT ON TABLE public.guild_stewardships IS
  'Guildes tenues par un intendant pour Pi, en attendant qu''on les reprenne. Écrite seulement par release_guild_to_pi, restore_guild_from_pi et decide_guild_claim.';
ALTER TABLE public.guild_stewardships ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guild_stewardships FROM anon, authenticated;
GRANT SELECT ON public.guild_stewardships TO authenticated;
GRANT ALL ON public.guild_stewardships TO service_role;
DROP POLICY IF EXISTS "Steward and platform admins read stewardships" ON public.guild_stewardships;
CREATE POLICY "Steward and platform admins read stewardships" ON public.guild_stewardships FOR SELECT TO authenticated
  USING (steward_user_id = auth.uid() OR public.has_role(auth.uid(), 'admin') OR public.is_platform_superadmin(auth.uid()));

CREATE OR REPLACE FUNCTION public.guild_stewarded_by_me(p_guild_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p_guild_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM guild_stewardships s WHERE s.guild_id = p_guild_id AND s.steward_user_id = auth.uid())
$$;
REVOKE ALL ON FUNCTION public.guild_stewarded_by_me(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.guild_stewarded_by_me(uuid) TO anon, authenticated, service_role;

-- Le bandeau de la page : « cette fiche attend une personne » (une guilde tenue pour Pi).
CREATE OR REPLACE FUNCTION public.guild_held_for_pi(p_guild_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM guild_stewardships s WHERE s.guild_id = p_guild_id)
$$;
REVOKE ALL ON FUNCTION public.guild_held_for_pi(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.guild_held_for_pi(uuid) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.release_guild_to_pi(p_guild_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); g guilds%ROWTYPE; v_pi uuid;
BEGIN
  IF v_uid IS NULL OR NOT (public.has_role(v_uid, 'admin') OR public.is_platform_superadmin(v_uid)) THEN
    RAISE EXCEPTION 'stewardship.not_allowed' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO g FROM guilds WHERE id = p_guild_id FOR UPDATE;
  IF g.id IS NULL OR coalesce(g.is_deleted, false) THEN RAISE EXCEPTION 'stewardship.not_found' USING ERRCODE = '22023'; END IF;
  IF NOT (g.created_by_user_id = v_uid OR public.is_guild_admin(g.id, v_uid)) THEN
    RAISE EXCEPTION 'stewardship.not_allowed' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM guild_stewardships s WHERE s.guild_id = g.id) THEN RETURN; END IF;
  IF g.claimed_at IS NULL AND (g.auto_created_by_agent_id IS NOT NULL OR g.claim_origin_company_id IS NOT NULL) THEN
    RAISE EXCEPTION 'stewardship.already_claimable' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM user_guild_plans p WHERE p.guild_id = g.id AND p.status IN ('active', 'past_due', 'grace'))
     OR EXISTS (SELECT 1 FROM guild_seat_orders o WHERE o.guild_id = g.id AND o.status IN ('active', 'past_due')) THEN
    RAISE EXCEPTION 'stewardship.paid_members' USING ERRCODE = '22023';
  END IF;
  SELECT agent_id INTO v_pi FROM platform_agents WHERE key = 'pi';
  IF v_pi IS NULL THEN
    -- Le premier admin qui passe une fiche à Pi en devient le gestionnaire : c'est lui qui décide des revendications.
    PERFORM pg_advisory_xact_lock(hashtext('platform_agents:pi'));
    SELECT agent_id INTO v_pi FROM platform_agents WHERE key = 'pi';
    IF v_pi IS NULL THEN
      INSERT INTO agents (name, description, system_prompt, creator_user_id, is_published)
      VALUES ('Pi', 'Tient les fiches de guilde en attendant qu''une personne les reprenne.',
              'Agent de la plateforme : tient les fiches à reprendre. Ne converse pas.', v_uid, false)
      RETURNING id INTO v_pi;
      INSERT INTO platform_agents (key, agent_id) VALUES ('pi', v_pi);
    END IF;
  END IF;
  INSERT INTO guild_stewardships (guild_id, steward_user_id, previous_agent_id, previous_claimed_at, previous_claimed_by)
  VALUES (g.id, v_uid, g.auto_created_by_agent_id, g.claimed_at, g.claimed_by);
  UPDATE guilds SET auto_created_by_agent_id = v_pi, claimed_at = NULL, claimed_by = NULL WHERE id = g.id;
END $$;
REVOKE ALL ON FUNCTION public.release_guild_to_pi(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.release_guild_to_pi(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.restore_guild_from_pi(p_guild_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); s guild_stewardships%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'stewardship.not_allowed' USING ERRCODE = '42501'; END IF;
  PERFORM 1 FROM guilds WHERE id = p_guild_id FOR UPDATE;
  SELECT * INTO s FROM guild_stewardships WHERE guild_id = p_guild_id;
  IF s.guild_id IS NULL THEN RAISE EXCEPTION 'stewardship.not_found' USING ERRCODE = '22023'; END IF;
  IF NOT (s.steward_user_id = v_uid OR public.is_platform_superadmin(v_uid)) THEN
    RAISE EXCEPTION 'stewardship.not_allowed' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM guild_claim_requests c WHERE c.guild_id = p_guild_id AND c.status = 'pending') THEN
    RAISE EXCEPTION 'stewardship.pending_claims' USING ERRCODE = '22023';
  END IF;
  UPDATE guilds SET auto_created_by_agent_id = s.previous_agent_id, claimed_at = s.previous_claimed_at,
    claimed_by = s.previous_claimed_by WHERE id = p_guild_id;
  DELETE FROM guild_stewardships WHERE guild_id = p_guild_id;
END $$;
REVOKE ALL ON FUNCTION public.restore_guild_from_pi(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.restore_guild_from_pi(uuid) TO authenticated;

-- Appelée par decide_guild_claim seulement (pas de droit d'exécution pour les comptes).
CREATE OR REPLACE FUNCTION public.end_guild_stewardship(p_guild_id uuid, p_new_lead uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s guild_stewardships%ROWTYPE;
BEGIN
  SELECT * INTO s FROM guild_stewardships WHERE guild_id = p_guild_id FOR UPDATE;
  IF s.guild_id IS NULL THEN RETURN; END IF;
  IF s.steward_user_id IS DISTINCT FROM p_new_lead THEN
    -- Le registre ne se change que par ses fonctions : on se signale comme l'une d'elles.
    PERFORM set_config('ctg.quest_cadre_rpc', 'on', true);
    UPDATE guild_members SET role = 'MEMBER' WHERE guild_id = p_guild_id AND user_id = s.steward_user_id;
    -- L'intendant reste dans chaque quête, comme contributeur ; la personne acceptée en devient créatrice.
    INSERT INTO quest_participants (quest_id, user_id, access_level)
    SELECT q.id, s.steward_user_id, 'contributeur' FROM quests q
    WHERE q.guild_id = p_guild_id AND q.created_by_user_id = s.steward_user_id
      AND NOT EXISTS (SELECT 1 FROM quest_participants qp WHERE qp.quest_id = q.id AND qp.user_id = s.steward_user_id);
    UPDATE quest_participants qp SET access_level = 'contributeur'
    FROM quests q
    WHERE q.id = qp.quest_id AND q.guild_id = p_guild_id AND qp.user_id = s.steward_user_id
      AND (qp.access_level IS NULL OR qp.access_level IN ('lead', 'equipe'));
    UPDATE quests SET created_by_user_id = p_new_lead
    WHERE guild_id = p_guild_id AND created_by_user_id = s.steward_user_id;
    PERFORM set_config('ctg.quest_cadre_rpc', '', true);
  END IF;
  DELETE FROM guild_stewardships WHERE guild_id = p_guild_id;
END $$;
REVOKE ALL ON FUNCTION public.end_guild_stewardship(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.end_guild_stewardship(uuid, uuid) TO service_role;

-- L'écran « Fiches que je tiens » (Admin › Guildes) : les guildes que l'admin gère, ce qui empêcherait de les passer.
CREATE OR REPLACE FUNCTION public.my_stewardable_guilds()
RETURNS TABLE (guild_id uuid, name text, logo_url text, stewarded boolean, claimable_elsewhere boolean, paid boolean,
  members integer, quests integer, open_needs integer, pending_claims integer, created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR NOT (public.has_role(v_uid, 'admin') OR public.is_platform_superadmin(v_uid)) THEN
    RAISE EXCEPTION 'stewardship.not_allowed' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT g.id, g.name::text, g.logo_url::text,
    s.guild_id IS NOT NULL,
    s.guild_id IS NULL AND g.claimed_at IS NULL AND (g.auto_created_by_agent_id IS NOT NULL OR g.claim_origin_company_id IS NOT NULL),
    EXISTS (SELECT 1 FROM user_guild_plans p WHERE p.guild_id = g.id AND p.status IN ('active', 'past_due', 'grace'))
      OR EXISTS (SELECT 1 FROM guild_seat_orders o WHERE o.guild_id = g.id AND o.status IN ('active', 'past_due')),
    (SELECT count(*)::int FROM guild_members m WHERE m.guild_id = g.id),
    (SELECT count(*)::int FROM quests q WHERE q.guild_id = g.id AND NOT coalesce(q.is_deleted, false)),
    (SELECT count(*)::int FROM quest_needs n JOIN quests q ON q.id = n.quest_id
      WHERE q.guild_id = g.id AND NOT coalesce(q.is_deleted, false) AND upper(coalesce(n.status, 'OPEN')) = 'OPEN'),
    (SELECT count(*)::int FROM guild_claim_requests c WHERE c.guild_id = g.id AND c.status = 'pending'),
    g.created_at
  FROM guilds g
  LEFT JOIN guild_stewardships s ON s.guild_id = g.id
  WHERE NOT coalesce(g.is_deleted, false)
    AND (g.created_by_user_id = v_uid OR s.steward_user_id = v_uid
         OR EXISTS (SELECT 1 FROM guild_members m WHERE m.guild_id = g.id AND m.user_id = v_uid AND m.role = 'ADMIN'))
  ORDER BY g.name;
END $$;
REVOKE ALL ON FUNCTION public.my_stewardable_guilds() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_stewardable_guilds() TO authenticated;

-- Vues personnelles : ce que l'on tient en intendant n'y paraît plus (seule ligne ajoutée à chacune). my_active_quests
-- est reprise de sa dernière version, 20270113140000_quest_visits (16 colonnes : dernière visite, activité sur 30 jours,
-- date de création) : la première correction partait d'une version plus ancienne et a été refusée (42P13, 28/12).
-- my_guilds_activity est reprise de la version appliquée par Lovable (drizzle/migrations/0109) : follows.target_id est
-- un texte, converti en uuid ; la version de supabase/migrations l'avait oublié (42804, 28/12).
CREATE OR REPLACE FUNCTION public.my_active_quests()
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
      AND NOT public.guild_stewarded_by_me(q.guild_id)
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

CREATE OR REPLACE FUNCTION public.my_guilds_activity(p_days integer DEFAULT 14)
RETURNS TABLE (
  guild_id uuid, name text, logo_url text, posts integer, last_post text, last_post_at timestamptz,
  new_members integer, new_quests integer, last_quest_id uuid, last_quest_title text, last_activity_at timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH me AS (SELECT auth.uid() AS uid, now() - make_interval(days => least(greatest(coalesce(p_days, 14), 1), 60)) AS since),
  mine AS (
    SELECT gm.guild_id FROM guild_members gm, me WHERE gm.user_id = me.uid
    UNION
    SELECT f.target_id::uuid FROM follows f, me WHERE f.follower_id = me.uid AND upper(f.target_type) = 'GUILD'
  ),
  stats AS (
    SELECT g.id, g.name, g.logo_url,
      (SELECT count(*)::int FROM feed_posts fp
        WHERE fp.context_type = 'GUILD' AND fp.context_id = g.id AND NOT coalesce(fp.is_deleted, false)
          AND fp.author_user_id IS DISTINCT FROM me.uid AND fp.created_at >= me.since) AS posts,
      lp.content AS last_post, lp.created_at AS last_post_at,
      (SELECT count(*)::int FROM guild_members gm
        WHERE gm.guild_id = g.id AND gm.user_id <> me.uid AND gm.joined_at >= me.since) AS new_members,
      (SELECT count(*)::int FROM quests q
        WHERE q.guild_id = g.id AND NOT coalesce(q.is_deleted, false) AND NOT coalesce(q.is_draft, false)
          AND q.created_at >= me.since) AS new_quests,
      lq.id AS last_quest_id, lq.title AS last_quest_title,
      greatest(lp.created_at, lq.created_at,
        (SELECT max(gm.joined_at) FROM guild_members gm WHERE gm.guild_id = g.id AND gm.user_id <> me.uid AND gm.joined_at >= me.since)) AS last_activity_at
    FROM me
    JOIN mine ON true
    JOIN guilds g ON g.id = mine.guild_id AND NOT coalesce(g.is_deleted, false)
      AND NOT public.guild_stewarded_by_me(g.id)
    LEFT JOIN LATERAL (
      SELECT fp.content, fp.created_at FROM feed_posts fp
      WHERE fp.context_type = 'GUILD' AND fp.context_id = g.id AND NOT coalesce(fp.is_deleted, false)
        AND fp.author_user_id IS DISTINCT FROM me.uid AND fp.created_at >= me.since
      ORDER BY fp.created_at DESC LIMIT 1) lp ON true
    LEFT JOIN LATERAL (
      SELECT q.id, q.title, q.created_at FROM quests q
      WHERE q.guild_id = g.id AND NOT coalesce(q.is_deleted, false) AND NOT coalesce(q.is_draft, false)
        AND q.created_at >= me.since
      ORDER BY q.created_at DESC LIMIT 1) lq ON true
    WHERE me.uid IS NOT NULL
  )
  SELECT * FROM stats
  WHERE posts > 0 OR new_members > 0 OR new_quests > 0
  ORDER BY last_activity_at DESC NULLS LAST
  LIMIT 8
$$;

CREATE OR REPLACE FUNCTION public.my_journeys()
RETURNS TABLE (journey text, context_type text, context_id uuid, context_name text, ref_id uuid, ref_name text,
  steps jsonb, started_at timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH me AS (SELECT auth.uid() AS uid),
  filled AS NOT MATERIALIZED (
    -- Une fiche « complète » a un logo et une présentation (jamais de texte de remplissage, cf. AGENTS.md).
    SELECT 'GUILD'::text AS t, g.id, g.name, coalesce(g.logo_url, '') <> '' AND coalesce(btrim(g.description), '') <> '' AS ok
    FROM guilds g WHERE NOT coalesce(g.is_deleted, false)
    UNION ALL
    SELECT 'COMPANY', c.id, c.name, coalesce(c.logo_url, '') <> '' AND coalesce(btrim(c.description), '') <> ''
    FROM companies c WHERE NOT coalesce(c.is_deleted, false)
  ),
  all_journeys AS (
    -- 1. Adhérent·e d'une guilde (adhésion depuis son site ou /rejoindre).
    SELECT 'member'::text AS journey, 'GUILD'::text AS ctype, p.guild_id AS cid, g.name AS cname,
      NULL::uuid AS ref_id, NULL::text AS ref_name, min(p.created_at) AS started,
      jsonb_build_array(
        jsonb_build_object('key', 'paid', 'done', true),
        jsonb_build_object('key', 'introduce', 'done', EXISTS (SELECT 1 FROM feed_posts f
          WHERE f.context_type = 'GUILD' AND f.context_id = p.guild_id AND f.author_user_id = me.uid AND NOT coalesce(f.is_deleted, false))),
        jsonb_build_object('key', 'follow_quest', 'done', EXISTS (SELECT 1 FROM quest_participants qp JOIN quests q ON q.id = qp.quest_id
          WHERE qp.user_id = me.uid AND q.guild_id = p.guild_id))
      ) AS steps
    FROM user_guild_plans p JOIN guilds g ON g.id = p.guild_id, me
    WHERE p.user_id = me.uid AND p.status = 'active' AND NOT coalesce(g.is_deleted, false)
    GROUP BY p.guild_id, g.name, me.uid

    -- 2. Sièges d'une structure : seulement pour qui les gère (manages_seat), jamais pour un simple admin de la guilde.
    UNION ALL
    SELECT 'seats', coalesce(s.payer_entity_type, 'PROFILE'), s.payer_entity_id, e.name, s.guild_id, g.name, min(s.created_at),
      jsonb_build_array(
        jsonb_build_object('key', 'paid', 'done', true),
        jsonb_build_object('key', 'assign', 'done', NOT bool_or(s.redeemed_by_user_id IS NULL)),
        jsonb_build_object('key', 'confirm', 'done', NOT EXISTS (SELECT 1 FROM guild_affiliations f
          WHERE f.guild_id = s.guild_id AND f.entity_type = s.payer_entity_type AND f.entity_id = s.payer_entity_id AND f.status = 'pending'))
      ) || CASE WHEN s.payer_entity_id IS NULL THEN '[]'::jsonb
        ELSE jsonb_build_array(jsonb_build_object('key', 'entity_profile', 'done', coalesce(bool_and(e.ok), false))) END
    FROM guild_membership_codes s
    JOIN guilds g ON g.id = s.guild_id
    LEFT JOIN filled e ON e.t = s.payer_entity_type AND e.id = s.payer_entity_id
    WHERE s.revoked_at IS NULL AND (s.valid_until IS NULL OR s.valid_until > now())
      AND public.manages_seat(s.guild_id, s.payer_user_id, s.payer_entity_type, s.payer_entity_id)
    GROUP BY s.guild_id, g.name, s.payer_entity_type, s.payer_entity_id, e.name

    -- 3. Revendication d'une fiche importée (la dernière demande non refusée par guilde).
    UNION ALL
    SELECT 'claim', 'GUILD', r.guild_id, e.name, NULL, NULL, r.created_at,
      jsonb_build_array(
        jsonb_build_object('key', 'requested', 'done', true),
        jsonb_build_object('key', 'accepted', 'done', r.status = 'accepted'),
        jsonb_build_object('key', 'profile', 'done', e.ok),
        jsonb_build_object('key', 'first_quest', 'done', EXISTS (SELECT 1 FROM quests q
          WHERE q.guild_id = r.guild_id AND NOT coalesce(q.is_deleted, false) AND NOT coalesce(q.is_draft, false)))
      )
    FROM (SELECT DISTINCT ON (c.guild_id) c.* FROM guild_claim_requests c, me
          WHERE c.user_id = me.uid AND c.status IN ('pending', 'accepted') ORDER BY c.guild_id, c.created_at DESC) r
    JOIN filled e ON e.t = 'GUILD' AND e.id = r.guild_id

    -- 4. Réseau intégré par son assistant, une fois le dossier validé : la guilde existe, il reste à la compléter.
    --    Un dossier pas encore validé n'est que dans « À traiter » (home_pending_actions), pas ici.
    UNION ALL
    SELECT 'network', 'GUILD', r.guild_id, e.name, NULL, NULL, r.validated_at,
      jsonb_build_array(
        jsonb_build_object('key', 'deposited', 'done', true),
        jsonb_build_object('key', 'validated', 'done', true),
        jsonb_build_object('key', 'profile', 'done', e.ok),
        -- Pas de besoin sans quête : tant que la guilde n'a aucune quête publiée, la dernière étape est d'en créer une.
        CASE WHEN EXISTS (SELECT 1 FROM quests q WHERE q.guild_id = r.guild_id
                          AND NOT coalesce(q.is_deleted, false) AND NOT coalesce(q.is_draft, false))
          THEN jsonb_build_object('key', 'first_needs', 'done', EXISTS (SELECT 1 FROM quest_needs n JOIN quests q ON q.id = n.quest_id
            WHERE q.guild_id = r.guild_id AND n.status = 'OPEN'))
          ELSE jsonb_build_object('key', 'first_quest', 'done', false) END)
    FROM integration_records r JOIN filled e ON e.t = 'GUILD' AND e.id = r.guild_id, me
    WHERE r.validated_by = me.uid
      AND NOT public.guild_stewarded_by_me(r.guild_id)

    -- 5. Quête dont on est responsable et qui a un cadre (activée depuis le site d'une guilde ou publiée ici).
    UNION ALL
    SELECT 'quest', 'QUEST', q.id, q.title, NULL, NULL, min(c.published_at),
      jsonb_build_array(
        jsonb_build_object('key', 'cadre', 'done', true),
        jsonb_build_object('key', 'team', 'done', (SELECT count(*) FROM quest_participants qp WHERE qp.quest_id = q.id) > 1),
        jsonb_build_object('key', 'needs_reviewed', 'done', NOT EXISTS (SELECT 1 FROM need_suggestions s
          WHERE s.quest_id = q.id AND s.kind = 'implied' AND s.status = 'suggested')),
        jsonb_build_object('key', 'needs', 'done', EXISTS (SELECT 1 FROM quest_needs n WHERE n.quest_id = q.id AND n.status = 'OPEN')))
    FROM quests q JOIN quest_cadres c ON c.quest_id = q.id, me
    WHERE q.closed_at IS NULL AND NOT coalesce(q.is_deleted, false) AND public.is_quest_admin(q.id, me.uid)
      AND NOT public.guild_stewarded_by_me(q.guild_id)
    GROUP BY q.id, q.title

    -- 6. Compétences → services réservables.
    UNION ALL
    SELECT 'skills', 'PROFILE', me.uid, NULL, NULL, NULL, min(k.created_at),
      jsonb_build_array(
        jsonb_build_object('key', 'confirm', 'done', bool_or(k.status = 'confirmed')),
        jsonb_build_object('key', 'service', 'done', EXISTS (SELECT 1 FROM services v
          WHERE v.provider_user_id = me.uid AND coalesce(v.is_active, true) AND NOT coalesce(v.is_deleted, false))),
        jsonb_build_object('key', 'availability', 'done', EXISTS (SELECT 1 FROM availability_rules a
          WHERE a.provider_user_id = me.uid AND coalesce(a.is_active, true))),
        jsonb_build_object('key', 'first_booking', 'done', EXISTS (SELECT 1 FROM bookings b
          WHERE b.provider_user_id = me.uid AND b.status IN ('ACCEPTED', 'CONFIRMED', 'COMPLETED'))))
    FROM capabilities k, me
    WHERE k.owner_type = 'profile' AND k.owner_id = me.uid AND k.category IN ('SKILLS', 'MENTORSHIP') AND k.status <> 'dismissed'
    GROUP BY me.uid

    -- 7. Votre profil, pour un compte de moins de 90 jours (décision de PA du 11/12 : le compte s'ouvre sans rien
    -- demander, le prénom et le nom viennent juste après, le reste ici, à son rythme).
    UNION ALL
    SELECT 'profile', 'PROFILE', me.uid, NULL, NULL, NULL, p.created_at,
      jsonb_build_array(
        jsonb_build_object('key', 'name', 'done', coalesce(btrim(p.name), '') <> ''),
        jsonb_build_object('key', 'photo', 'done', coalesce(p.avatar_url, '') <> ''),
        jsonb_build_object('key', 'linkedin', 'done', coalesce(p.linkedin_url, '') <> ''),
        jsonb_build_object('key', 'territory', 'done', EXISTS (SELECT 1 FROM user_territories ut WHERE ut.user_id = me.uid)),
        jsonb_build_object('key', 'interests', 'done', EXISTS (SELECT 1 FROM user_topics tp WHERE tp.user_id = me.uid)))
    FROM profiles p, me
    WHERE p.user_id = me.uid AND p.created_at > now() - interval '90 days'

    -- 8. Votre initiative, créée depuis moins de 90 jours (« Faire connaître mon initiative », ou à la main) :
    -- guilde ou lieu qu'on a créé (hors fiches importées et réseaux intégrés, qui ont leur parcours)…
    UNION ALL
    SELECT 'initiative', 'GUILD', g.id, g.name, NULL, NULL, g.created_at,
      jsonb_build_array(
        jsonb_build_object('key', 'presentation', 'done', coalesce(btrim(g.description), '') <> ''),
        jsonb_build_object('key', 'picture', 'done', coalesce(g.logo_url, '') <> ''),
        jsonb_build_object('key', 'members', 'done', (SELECT count(*) FROM guild_members m WHERE m.guild_id = g.id) > 1),
        jsonb_build_object('key', 'first_need', 'done', EXISTS (SELECT 1 FROM quest_needs n JOIN quests q ON q.id = n.quest_id
          WHERE q.guild_id = g.id AND n.status = 'OPEN')))
    FROM guilds g, me
    WHERE g.created_by_user_id = me.uid AND NOT coalesce(g.is_deleted, false) AND g.auto_created_by_agent_id IS NULL
      AND g.created_at > now() - interval '90 days'
      AND NOT EXISTS (SELECT 1 FROM integration_records r WHERE r.guild_id = g.id)

    -- … quête hors guilde qu'on a lancée (une quête à cadre a déjà le parcours « quest »)…
    UNION ALL
    SELECT 'initiative', 'QUEST', q.id, q.title, NULL, NULL, q.created_at,
      jsonb_build_array(
        jsonb_build_object('key', 'presentation', 'done', coalesce(btrim(q.description), '') <> ''),
        jsonb_build_object('key', 'picture', 'done', coalesce(q.cover_image_url, '') <> ''),
        jsonb_build_object('key', 'first_need', 'done', EXISTS (SELECT 1 FROM quest_needs n WHERE n.quest_id = q.id AND n.status = 'OPEN')),
        jsonb_build_object('key', 'team', 'done', (SELECT count(*) FROM quest_participants qp WHERE qp.quest_id = q.id) > 1))
    FROM quests q, me
    WHERE q.created_by_user_id = me.uid AND q.guild_id IS NULL AND q.closed_at IS NULL AND NOT coalesce(q.is_deleted, false)
      AND q.created_at > now() - interval '90 days'
      AND NOT EXISTS (SELECT 1 FROM quest_cadres c WHERE c.quest_id = q.id)

    -- … ou organisation dont on est le contact.
    UNION ALL
    SELECT 'initiative', 'COMPANY', c.id, c.name, NULL, NULL, c.created_at,
      jsonb_build_array(
        jsonb_build_object('key', 'presentation', 'done', coalesce(btrim(c.description), '') <> ''),
        jsonb_build_object('key', 'picture', 'done', coalesce(c.logo_url, '') <> ''))
    FROM companies c, me
    WHERE c.contact_user_id = me.uid AND NOT coalesce(c.is_deleted, false) AND c.created_at > now() - interval '90 days'
  )
  ,
  -- Chaque étape porte « skipped » quand la personne l'a passée ; un parcours dont il ne reste que des étapes
  -- passées n'est plus en cours.
  marked AS (
    SELECT j.*, (
      SELECT jsonb_agg(e || jsonb_build_object('skipped', EXISTS (
          SELECT 1 FROM journey_step_skips s
          WHERE s.user_id = (SELECT uid FROM me) AND s.journey = j.journey
            AND s.context_key = coalesce(j.cid::text, '') AND s.step_key = e ->> 'key'))
        ORDER BY o)
      FROM jsonb_array_elements(j.steps) WITH ORDINALITY AS x(e, o)
    ) AS marked_steps
    FROM all_journeys j
  )
  SELECT j.journey, j.ctype, j.cid, j.cname, j.ref_id, j.ref_name, j.marked_steps, j.started
  FROM marked j
  WHERE (SELECT uid FROM me) IS NOT NULL
    AND EXISTS (SELECT 1 FROM jsonb_array_elements(j.marked_steps) e
                WHERE NOT (e ->> 'done')::boolean AND NOT (e ->> 'skipped')::boolean)
$$;

-- La revendication acceptée met fin à l'intendance (seule ligne ajoutée).
CREATE OR REPLACE FUNCTION public.decide_guild_claim(p_id uuid, p_accept boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r guild_claim_requests%ROWTYPE; g guilds%ROWTYPE; v_agent uuid;
BEGIN
  SELECT * INTO r FROM guild_claim_requests WHERE id = p_id;
  IF r.id IS NULL OR p_accept IS NULL OR NOT public.can_decide_guild_claim(r.guild_id) THEN
    RAISE EXCEPTION 'Request not found' USING ERRCODE = '42501';
  END IF;
  -- La fiche d'abord : deux acceptations simultanées ne la donnent pas à deux personnes.
  SELECT * INTO g FROM guilds WHERE id = r.guild_id FOR UPDATE;
  SELECT * INTO r FROM guild_claim_requests WHERE id = p_id AND status = 'pending' FOR UPDATE;
  IF r.id IS NULL THEN RAISE EXCEPTION 'already_decided' USING ERRCODE = '22023'; END IF;
  IF p_accept THEN
    IF g.claimed_at IS NOT NULL OR g.is_deleted THEN RAISE EXCEPTION 'guild is not claimable' USING ERRCODE = '22023'; END IF;
    UPDATE guild_members SET role = 'ADMIN' WHERE guild_id = g.id AND user_id = r.user_id;
    IF NOT FOUND THEN INSERT INTO guild_members (guild_id, user_id, role) VALUES (g.id, r.user_id, 'ADMIN'); END IF;
    SELECT agent_user_id INTO v_agent FROM agents WHERE id = g.auto_created_by_agent_id;
    DELETE FROM guild_members WHERE guild_id = g.id AND user_id = v_agent;
    UPDATE guilds SET claimed_at = now(), claimed_by = r.user_id, created_by_user_id = r.user_id WHERE id = g.id;
    -- Fiche tenue par un intendant (PA, 28/12) : ses quêtes passent à la personne acceptée, l'intendant redevient membre.
    PERFORM public.end_guild_stewardship(g.id, r.user_id);
  END IF;
  -- Accepter une personne referme les autres demandes.
  WITH decided AS (
    UPDATE guild_claim_requests SET status = CASE WHEN p_accept AND id = r.id THEN 'accepted' ELSE 'refused' END,
      decided_by = auth.uid(), decided_at = now()
    WHERE status = 'pending' AND (id = r.id OR (p_accept AND guild_id = g.id)) RETURNING user_id, status)
  INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id, deep_link_url)
  SELECT d.user_id, 'GUILD_CLAIM_DECIDED', CASE d.status WHEN 'accepted' THEN 'Demande acceptée' ELSE 'Demande refusée' END,
    CASE d.status WHEN 'accepted' THEN 'Vous gérez maintenant « ' ELSE 'Votre demande n''a pas été retenue pour « ' END || g.name || ' ».',
    'GUILD', g.id::text, '/guilds/' || g.id FROM decided d;
END $$;

NOTIFY pgrst, 'reload schema';
