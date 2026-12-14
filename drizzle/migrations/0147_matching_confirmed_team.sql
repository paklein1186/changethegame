-- Rapprochement besoins ↔ compétences raccordé (décisions de PA, 2026-12-14).
--   1. Compétences confirmées seules : une compétence que la personne n'a pas confirmée n'est plus montrée aux
--      responsables d'une quête (get_opportunities) ni annoncée par les pings ; sa titulaire la voit encore, pour
--      l'inviter à la confirmer. Le moteur continue de la rapprocher, rien d'autre ne change.
--   2. L'équipe d'abord : quest_team_skills donne, pour une quête, les compétences confirmées que ses membres ont dit
--      apporter en la rejoignant (quest_resources.capability_id), nominatives, avec leur secteur et le besoin ouvert
--      qui leur ressemble le plus. Lues par qui lit le contenu de la quête, comme ses ressources.
-- Le reste des deux premières fonctions est leur définition précédente (20270115180000, 20270117090000).

CREATE OR REPLACE FUNCTION public.get_opportunities_before_demo_feve(p_scope text DEFAULT 'me'::text, p_guild_id uuid DEFAULT NULL::uuid, p_limit integer DEFAULT 60)
 RETURNS TABLE(match_id uuid, direction text, quest_id uuid, quest_title text, need_label text, need_kind text, need_category text, helper_type text, helper_id uuid, helper_name text, helper_avatar text, capability_id uuid, capability_label text, capability_status text, reason_fr text, reason_en text, score numeric, territory_ids uuid[], territory_names text[], topic_ids uuid[], my_verdict text, updated_at timestamp with time zone, capability_service_url text, capability_service_title text, request_sent boolean, can_mark_done boolean, done boolean, outcome_id uuid, trust_given boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH me AS (SELECT auth.uid() AS uid),
  my_guilds AS (SELECT gm.guild_id FROM public.guild_members gm, me WHERE gm.user_id = me.uid),
  my_companies AS (SELECT cm.company_id FROM public.company_members cm, me WHERE cm.user_id = me.uid),
  rows AS (
    SELECT m.id AS match_id, m.quest_id, q.title AS quest_title, q.public_visibility, q.guild_id AS quest_guild_id,
           q.created_by_user_id AS quest_owner,
           n.label AS need_label, n.kind AS need_kind, n.category AS need_category,
           c.id AS capability_id, c.owner_type AS helper_type, c.owner_id AS helper_id, c.label AS capability_label,
           c.status AS capability_status, public.capability_has_public_evidence(c.evidence) AS public_evidence,
           svc.url AS service_url, svc.title AS service_title,
           m.reason_fr, m.reason_en, m.score, m.updated_at,
           public.is_quest_holder(m.quest_id, (SELECT uid FROM me)) AS i_manage_quest,
           public.can_mark_opportunity_done(m.quest_id, (SELECT uid FROM me)) AS i_can_mark,
           oc.id AS outcome_id, coalesce(oc.trust_given, false) AS trust_given,
           (c.owner_type = 'profile' AND c.owner_id = (SELECT uid FROM me))
             OR (c.owner_type = 'guild' AND c.owner_id IN (SELECT guild_id FROM my_guilds))
             OR (c.owner_type = 'company' AND c.owner_id IN (SELECT company_id FROM my_companies)) AS i_am_helper
    FROM public.opportunity_matches m
    JOIN public.opportunity_needs n ON n.id = m.need_id
    JOIN public.capabilities c ON c.id = m.capability_id
    JOIN public.quests q ON q.id = m.quest_id
    LEFT JOIN LATERAL (
      SELECT e->>'url' AS url, s.title
      FROM jsonb_array_elements(c.evidence) e
      JOIN public.services s ON s.id::text = substring(e->>'url' from '^/services/([0-9a-fA-F-]{36})(?:\?sujet=[0-9a-fA-F-]{36})?$')
      WHERE e->>'kind' = 'service' AND s.is_deleted = false AND s.is_draft = false
        AND ((c.owner_type = 'profile' AND s.provider_user_id = c.owner_id)
          OR (c.owner_type = 'guild' AND (s.provider_guild_id = c.owner_id OR (upper(coalesce(s.owner_type::text, '')) = 'GUILD' AND s.owner_id::text = c.owner_id::text)))
          OR (c.owner_type = 'company' AND upper(coalesce(s.owner_type::text, '')) = 'COMPANY' AND s.owner_id::text = c.owner_id::text))
      LIMIT 1
    ) svc ON true
    LEFT JOIN LATERAL (
      SELECT o.id, o.trust_given FROM public.opportunity_outcomes o
      WHERE o.quest_id = m.quest_id AND lower(o.need_label) = lower(n.label)
        AND o.helper_type = c.owner_type AND o.helper_id = c.owner_id
      LIMIT 1
    ) oc ON true
    WHERE q.is_deleted = false AND coalesce(q.is_draft, false) = false AND c.status <> 'dismissed'
      AND public.can_access_quest(m.quest_id)
  ),
  visible AS (
    SELECT r.* FROM rows r, me
    WHERE me.uid IS NOT NULL
      -- Confirmées seules (PA, 2026-12-14) ; une compétence à confirmer n'est montrée qu'à sa titulaire, pour l'inviter à la confirmer.
      AND (r.capability_status = 'confirmed' OR r.i_am_helper)
      AND (r.need_kind = 'explicit' OR r.i_manage_quest OR r.i_am_helper)
      AND NOT (r.helper_type = 'profile' AND r.helper_id = r.quest_owner)
  )
  SELECT v.match_id,
         CASE WHEN v.i_am_helper THEN 'you_can_help' WHEN v.i_manage_quest THEN 'help_for_you' ELSE 'platform' END,
         v.quest_id, v.quest_title, v.need_label, v.need_kind, v.need_category,
         v.helper_type, v.helper_id,
         CASE v.helper_type
           WHEN 'profile' THEN (SELECT p.name FROM public.profiles p WHERE p.user_id = v.helper_id)
           WHEN 'guild' THEN (SELECT g.name FROM public.guilds g WHERE g.id = v.helper_id)
           ELSE (SELECT co.name FROM public.companies co WHERE co.id = v.helper_id) END,
         CASE v.helper_type
           WHEN 'profile' THEN (SELECT p.avatar_url FROM public.profiles p WHERE p.user_id = v.helper_id)
           WHEN 'guild' THEN (SELECT g.logo_url FROM public.guilds g WHERE g.id = v.helper_id)
           ELSE (SELECT co.logo_url FROM public.companies co WHERE co.id = v.helper_id) END,
         v.capability_id, v.capability_label, v.capability_status, v.reason_fr, v.reason_en, v.score,
         ARRAY(SELECT qt.territory_id FROM public.quest_territories qt WHERE qt.quest_id = v.quest_id),
         ARRAY(SELECT t.name FROM public.quest_territories qt JOIN public.territories t ON t.id = qt.territory_id
               WHERE qt.quest_id = v.quest_id AND t.is_deleted = false ORDER BY qt.is_primary DESC NULLS LAST),
         ARRAY(SELECT tp.topic_id FROM public.quest_topics tp WHERE tp.quest_id = v.quest_id),
         (SELECT f.verdict FROM public.opportunity_feedback f, me WHERE f.match_id = v.match_id AND f.user_id = me.uid),
         v.updated_at,
         v.service_url,
         v.service_title,
         EXISTS (SELECT 1 FROM public.opportunity_requests rq, me WHERE rq.match_id = v.match_id AND rq.requester_id = me.uid),
         v.i_can_mark AND NOT (v.helper_type = 'profile' AND v.helper_id = (SELECT uid FROM me)),
         v.outcome_id IS NOT NULL,
         v.outcome_id,
         v.trust_given
  FROM visible v
  WHERE NOT EXISTS (SELECT 1 FROM public.opportunity_feedback f, me
                    WHERE f.match_id = v.match_id AND f.user_id = me.uid AND f.verdict = 'not_relevant')
    AND CASE
      WHEN p_guild_id IS NOT NULL THEN
        v.quest_guild_id = p_guild_id
        OR EXISTS (SELECT 1 FROM public.quest_hosts h WHERE h.quest_id = v.quest_id AND upper(h.entity_type::text) = 'GUILD' AND h.entity_id = p_guild_id)
        OR (v.helper_type = 'guild' AND v.helper_id = p_guild_id)
        OR (v.helper_type = 'profile'
            AND EXISTS (SELECT 1 FROM public.guild_members gm WHERE gm.guild_id = p_guild_id AND gm.user_id = v.helper_id)
            AND (
              EXISTS (SELECT 1 FROM public.quest_topics qt JOIN public.guild_topics gt ON gt.topic_id = qt.topic_id
                      WHERE qt.quest_id = v.quest_id AND gt.guild_id = p_guild_id)
              OR EXISTS (SELECT 1 FROM public.quest_territories qtr JOIN public.guild_territories gtr ON gtr.guild_id = p_guild_id
                         WHERE qtr.quest_id = v.quest_id
                           AND (qtr.territory_id = gtr.territory_id
                                OR EXISTS (SELECT 1 FROM public.get_territory_ancestors(qtr.territory_id) a WHERE a.id = gtr.territory_id)))
            ))
      WHEN p_scope = 'me' THEN v.i_am_helper OR v.i_manage_quest
      WHEN p_scope = 'guilds' THEN
        v.quest_guild_id IN (SELECT guild_id FROM my_guilds)
        OR (v.helper_type = 'guild' AND v.helper_id IN (SELECT guild_id FROM my_guilds))
      ELSE true
    END
  ORDER BY (v.i_am_helper OR v.i_manage_quest) DESC, (v.capability_status = 'confirmed') DESC, v.score DESC, v.updated_at DESC
  LIMIT LEAST(GREATEST(p_limit, 1), 200);
$function$;

REVOKE ALL ON FUNCTION public.get_opportunities_before_demo_feve(text, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_opportunities_before_demo_feve(text, uuid, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.opportunity_ping_candidates()
RETURNS TABLE (match_id uuid, user_id uuid, side text, quest_id uuid, quest_title text, need text, offer text, helper text, score numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH m AS (
    SELECT om.id, om.quest_id, om.score, n.label AS need, c.owner_type, c.owner_id,
      coalesce(c.label_i18n->>'fr', c.label) AS offer, q.title AS quest_title, q.created_by_user_id, c.status AS cap_status
    FROM opportunity_matches om
    JOIN opportunity_needs n ON n.id = om.need_id
    JOIN capabilities c ON c.id = om.capability_id
    JOIN quests q ON q.id = om.quest_id
    WHERE om.created_at > greatest((SELECT s.since FROM opportunity_ping_state s), now() - interval '14 days')
      AND coalesce(q.is_deleted, false) = false AND coalesce(q.is_draft, false) = false
      AND c.status <> 'dismissed' AND c.merged_into IS NULL
  ),
  named AS (
    SELECT m.*, CASE m.owner_type
      WHEN 'profile' THEN (SELECT nullif(btrim(p.name), '') FROM profiles p WHERE p.user_id = m.owner_id)
      WHEN 'guild' THEN (SELECT g.name FROM guilds g WHERE g.id = m.owner_id)
      WHEN 'company' THEN (SELECT co.name FROM companies co WHERE co.id = m.owner_id) END AS helper
    FROM m
  ),
  leads AS (
    SELECT DISTINCT nm.id AS match_id, u.uid AS user_id, 'lead'::text AS side
    FROM named nm
    CROSS JOIN LATERAL (
      SELECT nm.created_by_user_id AS uid
      UNION SELECT qp.user_id FROM quest_participants qp WHERE qp.quest_id = nm.quest_id
    ) u
    WHERE u.uid IS NOT NULL AND public.is_quest_admin(nm.quest_id, u.uid)
      -- Les responsables n'entendent parler que de compétences confirmées (PA, 2026-12-14).
      AND nm.cap_status = 'confirmed'
      AND NOT (nm.owner_type = 'profile' AND nm.owner_id = u.uid)
  ),
  helpers AS (
    SELECT DISTINCT nm.id AS match_id, u.uid AS user_id, 'helper'::text AS side
    FROM named nm
    CROSS JOIN LATERAL (
      SELECT nm.owner_id AS uid WHERE nm.owner_type = 'profile'
      UNION SELECT gm.user_id FROM guild_members gm
        WHERE nm.owner_type = 'guild' AND gm.guild_id = nm.owner_id AND public.is_guild_admin(nm.owner_id, gm.user_id)
      UNION SELECT cm.user_id FROM company_members cm
        WHERE nm.owner_type = 'company' AND cm.company_id = nm.owner_id AND public.is_company_admin(nm.owner_id, cm.user_id)
    ) u
    WHERE u.uid IS NOT NULL AND public.quest_access_level(nm.quest_id, u.uid) <> 'none'
      AND NOT public.is_quest_admin(nm.quest_id, u.uid)
  ),
  both_sides AS (SELECT * FROM leads UNION ALL SELECT * FROM helpers)
  SELECT b.match_id, b.user_id, b.side, nm.quest_id, nm.quest_title, nm.need, nm.offer, coalesce(nm.helper, '—'), nm.score
  FROM both_sides b
  JOIN named nm ON nm.id = b.match_id
  WHERE NOT EXISTS (SELECT 1 FROM opportunity_match_pings p WHERE p.match_id = b.match_id AND p.user_id = b.user_id)
    AND NOT EXISTS (SELECT 1 FROM opportunity_feedback f WHERE f.match_id = b.match_id AND f.user_id = b.user_id
                      AND f.verdict = 'not_relevant')
    AND NOT EXISTS (SELECT 1 FROM notification_preferences np WHERE np.user_id = b.user_id
                      AND (np.notify_opportunity_matches = false OR np.channel_in_app_enabled = false))
    AND EXISTS (SELECT 1 FROM profiles p WHERE p.user_id = b.user_id)
$$;
REVOKE ALL ON FUNCTION public.opportunity_ping_candidates() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.opportunity_ping_candidates() TO service_role;

CREATE OR REPLACE FUNCTION public.quest_team_skills(p_quest_id uuid)
RETURNS TABLE (user_id uuid, name text, avatar_url text, capability_id uuid, label text, label_i18n jsonb,
               sector_topic_id uuid, need_id uuid, need_label text, similarity numeric)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE v_uid uuid := auth.uid(); v_lead boolean;
BEGIN
  -- Comme les ressources de la quête : qui en lit le contenu.
  IF v_uid IS NULL OR NOT (public.can_access_quest(p_quest_id) OR public.is_quest_admin(p_quest_id, v_uid)) THEN RETURN; END IF;
  v_lead := public.is_quest_holder(p_quest_id, v_uid);
  RETURN QUERY
  WITH skills AS (
    SELECT DISTINCT ON (r.offered_by, c.id) r.offered_by, c.id, c.label, c.label_i18n, c.embedding,
      CASE WHEN c.sector_confirmed THEN c.sector_topic_id END AS sector
    FROM quest_resources r
    JOIN capabilities c ON c.id = r.capability_id
    WHERE r.quest_id = p_quest_id AND r.offered_by IS NOT NULL
      AND c.owner_type = 'profile' AND c.owner_id = r.offered_by AND c.status = 'confirmed'
      -- Encore dans l'équipe : un ancien membre n'apporte plus rien.
      AND (public.quest_access_level(p_quest_id, r.offered_by) <> 'none' OR public.is_quest_admin(p_quest_id, r.offered_by))
  )
  SELECT s.offered_by, nullif(btrim(p.name), ''), p.avatar_url, s.id, s.label, s.label_i18n, s.sector,
         best.id, best.label, best.sim
  FROM skills s
  JOIN profiles p ON p.user_id = s.offered_by
  LEFT JOIN LATERAL (
    -- Le besoin ouvert le plus proche ; un besoin supposé reste réservé aux responsables, comme dans get_opportunities.
    SELECT n.id, n.label, round((1 - (n.embedding <=> s.embedding))::numeric, 3) AS sim
    FROM opportunity_needs n
    WHERE s.embedding IS NOT NULL AND n.quest_id = p_quest_id AND n.embedding IS NOT NULL
      AND (n.kind = 'explicit' OR v_lead)
      AND 1 - (n.embedding <=> s.embedding) >= 0.36
    ORDER BY n.embedding <=> s.embedding
    LIMIT 1
  ) best ON true
  ORDER BY best.sim DESC NULLS LAST, s.label;
END $$;
REVOKE ALL ON FUNCTION public.quest_team_skills(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.quest_team_skills(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
