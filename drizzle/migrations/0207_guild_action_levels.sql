-- « Qui peut… » en niveaux, vérifié par la base (décision de PA, 2026-12-15 : voter = niveau 2, proposer = niveau 3,
-- réglable par guilde). Les niveaux sont ceux de guild_member_level : 2 adhérent, 3 actif, 5 admin.
--
-- - features_config.voteMinLevel et decisionMinLevel ('2', '3' ou '5'). Une guilde qui avait déjà enregistré
--   decisionProposerRole garde son choix : ADMIN → 5, MEMBER → 2. Sans réglage : voter 2, proposer 3.
-- - Une décision peut restreindre son vote (can_vote_audience_type), jamais l'élargir sous le niveau de la guilde.
-- - members_only_voting garde son effet à l'écran (les décisions sont réservées aux adhérents à jour) et la base
--   l'applique désormais aussi à la lecture.
-- - Une décision ne change plus de guilde, de quête ni d'auteur depuis un compte : sans cela, on contournait la règle
--   en créant ailleurs puis en déplaçant. Les admins de la guilde (ou le public « qui gère » de la décision) l'ouvrent,
--   la ferment et notent son résultat : l'écran leur montrait ces boutons, la base les refusait en silence.
-- Annulation : supabase/rollbacks/20270119380000_guild_action_levels.sql

CREATE OR REPLACE FUNCTION public.guild_action_min_level(_guild_id uuid, _action text)
RETURNS smallint LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT (CASE _action
    WHEN 'vote' THEN CASE WHEN g.features_config ->> 'voteMinLevel' IN ('2', '3', '5')
      THEN (g.features_config ->> 'voteMinLevel')::int ELSE 2 END
    WHEN 'propose' THEN CASE
      WHEN g.features_config ->> 'decisionMinLevel' IN ('2', '3', '5') THEN (g.features_config ->> 'decisionMinLevel')::int
      WHEN g.features_config ->> 'decisionProposerRole' = 'ADMIN' THEN 5
      WHEN g.features_config ->> 'decisionProposerRole' = 'MEMBER' THEN 2
      ELSE 3 END
    ELSE 5 END)::smallint
  FROM public.guilds g WHERE g.id = _guild_id
$$;
REVOKE ALL ON FUNCTION public.guild_action_min_level(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.guild_action_min_level(uuid, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.guild_action_allows(_guild_id uuid, _user_id uuid, _action text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _user_id IS NOT NULL
    AND coalesce(public.guild_member_level(_guild_id, _user_id) >= public.guild_action_min_level(_guild_id, _action), false)
$$;
REVOKE ALL ON FUNCTION public.guild_action_allows(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.guild_action_allows(uuid, uuid, text) TO authenticated, service_role;

-- Pour l'écran : ce que la personne connectée peut faire dans cette guilde.
CREATE OR REPLACE FUNCTION public.my_guild_action_rights(p_guild_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'vote', public.guild_action_allows(p_guild_id, auth.uid(), 'vote'),
    'propose', public.guild_action_allows(p_guild_id, auth.uid(), 'propose'))
$$;
REVOKE ALL ON FUNCTION public.my_guild_action_rights(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_guild_action_rights(uuid) TO authenticated, service_role;

-- Reprise de 20261225090000 ; deux contrôles ajoutés pour les guildes.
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
    -- « Voir les décisions : adhérents à jour » (members_only_voting) : sauf une décision ouverte à tout le monde.
    IF p.visibility_audience_type IS DISTINCT FROM 'PUBLIC' AND (p.created_by = p_user_id) IS NOT TRUE
       AND NOT public.guild_members_only_allows(p.entity_id, p_user_id, 'vote') THEN
      RETURN false;
    END IF;
    IF p_action = 'view' THEN
      RETURN true;
    END IF;
    -- Voter : le niveau demandé par la guilde, puis le public choisi pour cette décision, qui ne peut que restreindre.
    IF NOT public.guild_action_allows(p.entity_id, p_user_id, 'vote') THEN
      RETURN false;
    END IF;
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

DROP POLICY IF EXISTS "Members can create polls" ON public.decision_polls;
CREATE POLICY "Members can create polls"
  ON public.decision_polls FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = created_by
    AND (upper(entity_type) <> 'GUILD' OR public.guild_action_allows(entity_id, auth.uid(), 'propose'))
  );

CREATE OR REPLACE FUNCTION public.decision_poll_manager(p_guild_id uuid, p_user_id uuid, p_audience text, p_role_ids uuid[])
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p_user_id IS NOT NULL AND (public.is_guild_admin(p_guild_id, p_user_id)
    OR (p_audience IN ('SELECTED_ROLES', 'OPERATIONS_TEAM')
        AND public.guild_audience_allows(p_guild_id, p_user_id, p_audience, p_role_ids)))
$$;
REVOKE ALL ON FUNCTION public.decision_poll_manager(uuid, uuid, text, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decision_poll_manager(uuid, uuid, text, uuid[]) TO authenticated, service_role;

DROP POLICY IF EXISTS "Guild managers can update polls" ON public.decision_polls;
CREATE POLICY "Guild managers can update polls"
  ON public.decision_polls FOR UPDATE TO authenticated
  USING (entity_type = 'GUILD' AND public.decision_poll_manager(entity_id, auth.uid(), can_manage_decision_audience_type, can_manage_decision_role_ids))
  WITH CHECK (entity_type = 'GUILD' AND public.decision_poll_manager(entity_id, auth.uid(), can_manage_decision_audience_type, can_manage_decision_role_ids));

CREATE OR REPLACE FUNCTION public.guard_decision_poll_update()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  v_managed text[] := ARRAY['status', 'outcome_summary', 'closes_at', 'updated_at'];
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN RETURN NEW; END IF;
  IF (NEW.entity_type, NEW.entity_id, NEW.created_by) IS DISTINCT FROM (OLD.entity_type, OLD.entity_id, OLD.created_by) THEN
    RAISE EXCEPTION 'Une décision ne change ni d''entité ni d''auteur' USING ERRCODE = '42501';
  END IF;
  -- Qui gère sans être l'auteur ouvre, ferme et note le résultat : la question et ses règles restent celles de l'auteur.
  IF OLD.created_by IS DISTINCT FROM auth.uid() AND (to_jsonb(NEW) - v_managed) IS DISTINCT FROM (to_jsonb(OLD) - v_managed) THEN
    RAISE EXCEPTION 'Seul l''auteur change le contenu de sa décision' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_guard_decision_poll_update ON public.decision_polls;
CREATE TRIGGER trg_guard_decision_poll_update BEFORE UPDATE ON public.decision_polls
  FOR EACH ROW EXECUTE FUNCTION public.guard_decision_poll_update();

NOTIFY pgrst, 'reload schema';
