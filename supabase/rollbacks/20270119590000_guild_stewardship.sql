-- Retour arrière de 20270119590000_guild_stewardship : les fonctions d'avant, puis la table et les fonctions retirées.
-- Les guildes passées à Pi restent à revendiquer (auto_created_by_agent_id) : rendez-les d'abord (restore_guild_from_pi).
SET LOCAL lock_timeout = '5s';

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

DROP FUNCTION IF EXISTS public.my_stewardable_guilds();
DROP FUNCTION IF EXISTS public.end_guild_stewardship(uuid, uuid);
DROP FUNCTION IF EXISTS public.restore_guild_from_pi(uuid);
DROP FUNCTION IF EXISTS public.release_guild_to_pi(uuid);
DROP FUNCTION IF EXISTS public.guild_stewarded_by_me(uuid);
DROP FUNCTION IF EXISTS public.guild_held_for_pi(uuid);
DROP TABLE IF EXISTS public.guild_stewardships;
-- platform_agents reste : l'agent Pi peut encore porter des fiches.

NOTIFY pgrst, 'reload schema';
