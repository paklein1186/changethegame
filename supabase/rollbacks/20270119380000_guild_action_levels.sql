-- Annule 20270119380000_guild_action_levels.sql (les clés voteMinLevel / decisionMinLevel enregistrées restent, sans effet).
DROP TRIGGER IF EXISTS trg_guard_decision_poll_update ON public.decision_polls;
DROP FUNCTION IF EXISTS public.guard_decision_poll_update();
DROP POLICY IF EXISTS "Guild managers can update polls" ON public.decision_polls;
DROP POLICY IF EXISTS "Members can create polls" ON public.decision_polls;
CREATE POLICY "Members can create polls"
  ON public.decision_polls FOR INSERT
  WITH CHECK (
    auth.uid() = created_by
    AND (
      entity_type <> 'GUILD'
      OR EXISTS (
        SELECT 1 FROM public.guild_members gm JOIN public.guilds g ON g.id = gm.guild_id
        WHERE gm.guild_id = decision_polls.entity_id AND gm.user_id = auth.uid()
          AND (gm.role = 'ADMIN' OR COALESCE(g.features_config ->> 'decisionProposerRole', 'ADMIN') = 'MEMBER')
      )
    )
  );
CREATE OR REPLACE FUNCTION public.decision_poll_allows(p_poll_id uuid, p_user_id uuid, p_action text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  p record;
  v_member_role text;
  v_ok boolean;
BEGIN
  SELECT * INTO p FROM public.decision_polls WHERE id = p_poll_id;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF p.entity_type = 'GUILD' THEN
    SELECT gm.role INTO v_member_role FROM public.guild_members gm
    WHERE gm.guild_id = p.entity_id AND gm.user_id = p_user_id LIMIT 1;
    -- Voir
    IF p.status = 'DRAFT' THEN
      -- IS TRUE : sans compte, les comparaisons valent NULL, qui doit compter comme « non ».
      IF NOT ((p.created_by = p_user_id) IS TRUE OR (v_member_role = 'ADMIN') IS TRUE) THEN
        RETURN false;
      END IF;
    ELSIF NOT ((p.created_by = p_user_id) IS TRUE
               OR public.guild_audience_allows(p.entity_id, p_user_id, p.visibility_audience_type, p.allowed_visibility_role_ids)) THEN
      RETURN false;
    END IF;
    IF p_action = 'view' THEN
      RETURN true;
    END IF;
    -- Voter
    IF NOT public.guild_audience_allows(p.entity_id, p_user_id, p.can_vote_audience_type, p.allowed_vote_role_ids) THEN
      RETURN false;
    END IF;
  ELSE
    -- Autres entités : règle de lecture d'origine (membres de l'entité).
    v_ok := CASE p.entity_type
      WHEN 'QUEST' THEN public.quest_access_level(p.entity_id, p_user_id) = 'full'
                     AND (EXISTS (SELECT 1 FROM public.quest_participants WHERE quest_id = p.entity_id AND user_id = p_user_id)
                          OR EXISTS (SELECT 1 FROM public.quests WHERE id = p.entity_id AND created_by_user_id = p_user_id)
                          OR public.quest_member_level(p.entity_id, p_user_id) >= 3)
      WHEN 'POD' THEN EXISTS (SELECT 1 FROM public.pod_members WHERE pod_id = p.entity_id AND user_id = p_user_id)
      WHEN 'COMPANY' THEN EXISTS (SELECT 1 FROM public.company_members WHERE company_id = p.entity_id AND user_id = p_user_id)
      ELSE true
    END;
    IF v_ok IS NOT TRUE THEN
      RETURN false;
    END IF;
    IF p_action = 'view' THEN
      RETURN true;
    END IF;
  END IF;

  -- Voter ou changer son vote : décision ouverte.
  IF p.status <> 'OPEN' OR (p.opens_at IS NOT NULL AND p.opens_at > now())
     OR (p.closes_at IS NOT NULL AND p.closes_at <= now()) THEN
    RETURN false;
  END IF;
  IF p_action = 'change_vote' AND NOT p.allow_vote_change THEN
    RETURN false;
  END IF;
  RETURN p_action IN ('vote', 'change_vote');
END;
$$;
DROP FUNCTION IF EXISTS public.my_guild_action_rights(uuid);
DROP FUNCTION IF EXISTS public.decision_poll_manager(uuid, uuid, text, uuid[]);
DROP FUNCTION IF EXISTS public.guild_action_allows(uuid, uuid, text);
DROP FUNCTION IF EXISTS public.guild_action_min_level(uuid, text);
