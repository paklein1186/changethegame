-- Retour en arrière de 20261225090000_quest_classes_register.sql.
-- Les liens de quête, les classes, le registre (niveaux, dates de fin) et la visibilité des tâches sont effacés ;
-- les quêtes, participants, tâches et contributions restent.
DROP TRIGGER IF EXISTS trg_guard_quest_participant ON public.quest_participants;
DROP TRIGGER IF EXISTS trg_quests_class_and_closure ON public.quests;
DROP POLICY IF EXISTS "Quest access: contributions" ON public.contribution_logs;
DROP POLICY IF EXISTS "Quest access: write discussions" ON public.feed_posts;
DROP POLICY IF EXISTS "Quest access: create decisions" ON public.decision_polls;
DROP POLICY IF EXISTS "Quest access: write comments" ON public.comments;
CREATE POLICY "Quest access: write comments" ON public.comments AS RESTRICTIVE FOR INSERT
  WITH CHECK (upper(target_type) NOT IN ('QUEST', 'QUEST_UPDATE', 'QUEST_PROPOSAL')
              OR public.can_access_quest(public.comment_target_quest(target_type, target_id)));

DROP POLICY IF EXISTS "Quest access: needs" ON public.quest_needs;
CREATE POLICY "Quest access: needs" ON public.quest_needs AS RESTRICTIVE FOR SELECT
  USING (public.can_access_quest(quest_id));
DROP POLICY IF EXISTS "Quest access: updates" ON public.quest_updates;
CREATE POLICY "Quest access: updates" ON public.quest_updates AS RESTRICTIVE FOR SELECT
  USING (author_id = auth.uid() OR public.can_access_quest(quest_id));
DROP POLICY IF EXISTS "Quest access: subtasks" ON public.quest_subtasks;
CREATE POLICY "Quest access: subtasks" ON public.quest_subtasks AS RESTRICTIVE FOR SELECT
  USING (assignee_user_id = auth.uid() OR auth.uid()::text = ANY (coalesce(assignee_user_ids::text[], '{}')) OR public.can_access_quest(quest_id));

DELETE FROM public.guild_entity_links WHERE quest_id IS NOT NULL;
DROP POLICY IF EXISTS "Guild entity links are readable" ON public.guild_entity_links;
CREATE POLICY "Guild entity links are readable" ON public.guild_entity_links FOR SELECT USING (
  (status = 'validated' AND (ends_at IS NULL OR ends_at > now())
    AND EXISTS (SELECT 1 FROM public.guilds g WHERE g.id = guild_id AND coalesce(g.is_deleted, false) = false))
  OR public.is_guild_admin(guild_id, auth.uid())
  OR public.is_my_entity(entity_type, entity_id)
);
DROP INDEX IF EXISTS public.uq_guild_entity_links_guild;
DROP INDEX IF EXISTS public.uq_guild_entity_links_quest;
DROP INDEX IF EXISTS public.idx_guild_entity_links_quest;
ALTER TABLE public.guild_entity_links DROP CONSTRAINT IF EXISTS guild_entity_links_link_type_check;
ALTER TABLE public.guild_entity_links DROP COLUMN IF EXISTS quest_id;
ALTER TABLE public.guild_entity_links ADD CONSTRAINT guild_entity_links_link_type_check
  CHECK (link_type IN ('member', 'territorial_support', 'network_place'));
ALTER TABLE public.guild_entity_links ADD CONSTRAINT guild_entity_links_guild_id_entity_type_entity_id_link_type_key
  UNIQUE (guild_id, entity_type, entity_id, link_type);

DROP FUNCTION IF EXISTS public.request_quest_link(uuid, text, uuid, text);
DROP FUNCTION IF EXISTS public.take_quest_task(uuid);
DROP FUNCTION IF EXISTS public.log_task_hours(uuid, numeric, text);
DROP FUNCTION IF EXISTS public.set_quest_register_entry(uuid, uuid, text, timestamptz);
DROP FUNCTION IF EXISTS public.guard_quest_participant();
DROP FUNCTION IF EXISTS public.quests_class_and_closure();

CREATE OR REPLACE FUNCTION public.quest_effective_access(_quest_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  q record;
  g record;
  v_guild uuid := public.quest_primary_guild(_quest_id);
BEGIN
  SELECT access_mode, access_min_level INTO q FROM quests WHERE id = _quest_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF q.access_mode <> 'inherit' THEN
    RETURN jsonb_build_object('mode', q.access_mode, 'min_level', q.access_min_level, 'inherited', false, 'guild_id', v_guild);
  END IF;
  IF v_guild IS NOT NULL THEN
    SELECT quest_access_default, quest_access_min_level INTO g FROM guilds WHERE id = v_guild;
    IF FOUND THEN
      RETURN jsonb_build_object('mode', g.quest_access_default, 'min_level', g.quest_access_min_level, 'inherited', true, 'guild_id', v_guild);
    END IF;
  END IF;
  RETURN jsonb_build_object('mode', 'public', 'min_level', 'N2', 'inherited', true, 'guild_id', v_guild);
END;
$$;

CREATE OR REPLACE FUNCTION public.quest_access_level(_quest_id uuid, _user_id uuid)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_eff jsonb := public.quest_effective_access(_quest_id);
  v_mode text;
  v_guild uuid;
  v_need int;
BEGIN
  IF v_eff IS NULL THEN RETURN 'none'; END IF;
  v_mode := v_eff->>'mode';
  IF v_mode = 'public' THEN RETURN 'full'; END IF;
  IF _user_id IS NULL THEN RETURN 'none'; END IF;
  IF public.is_platform_superadmin(_user_id)
     OR public.is_quest_admin(_quest_id, _user_id)
     OR EXISTS (SELECT 1 FROM quest_participants p WHERE p.quest_id = _quest_id AND p.user_id = _user_id
                  AND upper(coalesce(p.status, 'ACTIVE')) IN ('ACTIVE', 'ACCEPTED', 'APPROVED', 'COMPLETED', 'INVITED'))
     OR EXISTS (SELECT 1 FROM quest_access_grants ag WHERE ag.quest_id = _quest_id AND ag.user_id = _user_id
                  AND ag.revoked_at IS NULL AND (ag.expires_at IS NULL OR ag.expires_at > now())) THEN
    RETURN 'full';
  END IF;
  IF v_mode = 'hidden' THEN RETURN 'none'; END IF;
  v_guild := nullif(v_eff->>'guild_id', '')::uuid;
  IF v_guild IS NULL THEN
    RETURN CASE WHEN public.is_quest_circle_member(_quest_id, NULL, _user_id) THEN 'teaser' ELSE 'none' END;
  END IF;
  v_need := coalesce(substring(coalesce(v_eff->>'min_level', 'N2') from 'N([1-5])')::int, 2);
  RETURN CASE WHEN public.guild_member_level(v_guild, _user_id) >= v_need THEN 'teaser' ELSE 'none' END;
END;
$$;

CREATE OR REPLACE FUNCTION public.is_quest_admin(_quest_id uuid, _user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _user_id IS NOT NULL AND (
    EXISTS (SELECT 1 FROM public.quests q WHERE q.id = _quest_id AND q.created_by_user_id = _user_id)
    OR EXISTS (SELECT 1 FROM public.quest_participants p
               WHERE p.quest_id = _quest_id AND p.user_id = _user_id
                 AND upper(coalesce(p.role::text, '')) IN ('ADMIN', 'OWNER', 'HOST', 'CO_HOST'))
    OR EXISTS (SELECT 1 FROM public.quests q WHERE q.id = _quest_id AND (
         (q.guild_id IS NOT NULL AND public.is_guild_admin(q.guild_id, _user_id))
         OR (upper(coalesce(q.owner_type, '')) = 'GUILD' AND q.owner_id IS NOT NULL AND public.is_guild_admin(q.owner_id::uuid, _user_id))
         OR (upper(coalesce(q.owner_type, '')) = 'COMPANY' AND q.owner_id IS NOT NULL AND public.is_company_admin(q.owner_id::uuid, _user_id))))
    OR EXISTS (SELECT 1 FROM public.quest_hosts h WHERE h.quest_id = _quest_id AND (
         (upper(h.entity_type) = 'GUILD' AND public.is_guild_admin(h.entity_id, _user_id))
         OR (upper(h.entity_type) = 'COMPANY' AND public.is_company_admin(h.entity_id, _user_id))
         OR (upper(h.entity_type) IN ('USER', 'PROFILE') AND h.entity_id = _user_id)))
  )
$$;

CREATE OR REPLACE FUNCTION public.my_quest_access(p_quest_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'level', public.quest_access_level(p_quest_id, auth.uid()),
    'is_admin', public.is_quest_admin(p_quest_id, auth.uid()) OR public.is_platform_superadmin(auth.uid()),
    'effective', public.quest_effective_access(p_quest_id),
    'access_mode', (SELECT q.access_mode FROM public.quests q WHERE q.id = p_quest_id),
    'pending_request', EXISTS (SELECT 1 FROM public.quest_access_requests r
                               WHERE r.quest_id = p_quest_id AND r.user_id = auth.uid() AND r.status = 'pending'),
    'has_grant', EXISTS (SELECT 1 FROM public.quest_access_grants g
                         WHERE g.quest_id = p_quest_id AND g.user_id = auth.uid() AND g.revoked_at IS NULL))
$$;

CREATE OR REPLACE FUNCTION public.external_quest_access(p_user_id uuid, p_guild_id uuid, p_source text)
RETURNS TABLE (quest_id uuid, niveau text, accorde_par uuid, accorde_le timestamptz, expire_le timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH linked AS (
    SELECT l.quest_id FROM quest_external_links l JOIN quests q ON q.id = l.quest_id
    WHERE l.source = p_source AND q.guild_id = p_guild_id AND q.is_deleted = false
  ),
  rows AS (
    SELECT p.quest_id,
           CASE WHEN upper(coalesce(p.role::text, '')) IN ('ADMIN', 'OWNER', 'HOST', 'CO_HOST') THEN 'admin' ELSE 'equipe' END AS niveau,
           NULL::uuid AS accorde_par, p.created_at AS accorde_le, NULL::timestamptz AS expire_le
    FROM quest_participants p
    WHERE p.user_id = p_user_id AND p.quest_id IN (SELECT quest_id FROM linked)
      AND upper(coalesce(p.status, 'ACTIVE')) IN ('ACTIVE', 'ACCEPTED', 'APPROVED', 'COMPLETED')
    UNION ALL
    SELECT g.quest_id, 'lecture', g.granted_by, g.created_at, g.expires_at
    FROM quest_access_grants g
    WHERE g.user_id = p_user_id AND g.quest_id IN (SELECT quest_id FROM linked)
      AND g.revoked_at IS NULL AND (g.expires_at IS NULL OR g.expires_at > now())
  )
  SELECT DISTINCT ON (r.quest_id) r.quest_id, r.niveau, r.accorde_par, r.accorde_le, r.expire_le
  FROM rows r
  ORDER BY r.quest_id, CASE r.niveau WHEN 'admin' THEN 0 WHEN 'equipe' THEN 1 ELSE 2 END
$$;

CREATE OR REPLACE FUNCTION public.room_allows(p_room_id uuid, p_user_id uuid, p_action text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r record;
BEGIN
  SELECT * INTO r FROM public.discussion_rooms WHERE id = p_room_id;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  IF r.scope_type <> 'GUILD' THEN
    RETURN true;
  END IF;
  -- Comme l'écran : pour écrire ou répondre, il faut aussi pouvoir voir le salon.
  IF NOT public.guild_audience_allows(r.scope_id, p_user_id, r.audience_type, r.allowed_role_ids) THEN
    RETURN false;
  END IF;
  RETURN CASE p_action
    WHEN 'view' THEN true
    WHEN 'post' THEN public.guild_audience_allows(r.scope_id, p_user_id, r.can_post_audience_type, r.allowed_role_ids)
    WHEN 'reply' THEN public.guild_audience_allows(r.scope_id, p_user_id, r.can_reply_audience_type, r.allowed_role_ids)
    ELSE false
  END;
END;
$$;

CREATE OR REPLACE FUNCTION public.feed_post_readable(
  p_room_id uuid, p_context_type text, p_context_id uuid, p_visibility text, p_user_id uuid
) RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ctx text := upper(COALESCE(p_context_type, ''));
  v_guild uuid;
  v_default record;
  v_member_role text;
BEGIN
  IF p_room_id IS NOT NULL THEN
    IF NOT public.room_allows(p_room_id, p_user_id, 'view') THEN
      RETURN false;
    END IF;
  ELSIF v_ctx = 'GUILD_DISCUSSION' AND p_context_id IS NOT NULL THEN
    -- Ancien message sans salon : affiché dans le salon par défaut, il en suit la règle.
    SELECT * INTO v_default FROM public.discussion_rooms
    WHERE scope_type = 'GUILD' AND scope_id = p_context_id AND is_default
    ORDER BY created_at LIMIT 1;
    IF FOUND AND NOT public.guild_audience_allows(p_context_id, p_user_id, v_default.audience_type, v_default.allowed_role_ids) THEN
      RETURN false;
    END IF;
  END IF;

  IF COALESCE(p_visibility, 'public') = 'public' THEN
    RETURN true;
  END IF;

  -- Visibilité « members » / « admins » : choisie dans les discussions de guilde et de quête.
  IF v_ctx IN ('GUILD', 'GUILD_DISCUSSION') THEN
    v_guild := p_context_id;
  ELSIF v_ctx IN ('QUEST', 'QUEST_DISCUSSION') THEN
    SELECT q.guild_id INTO v_guild FROM public.quests q WHERE q.id = p_context_id;
  END IF;
  IF v_guild IS NULL THEN
    -- Pas de guilde de référence : « membres » = personne connectée, « admins » = admin de la plateforme.
    RETURN CASE p_visibility
      WHEN 'members' THEN p_user_id IS NOT NULL
      ELSE COALESCE(public.has_role(p_user_id, 'admin'::app_role), false)
    END;
  END IF;
  SELECT gm.role INTO v_member_role FROM public.guild_members gm
  WHERE gm.guild_id = v_guild AND gm.user_id = p_user_id LIMIT 1;
  RETURN CASE p_visibility
    WHEN 'members' THEN v_member_role IS NOT NULL
    WHEN 'admins' THEN v_member_role = 'ADMIN'
    ELSE false
  END;
END;
$$;

CREATE OR REPLACE FUNCTION public.feed_post_allows(p_post_id text, p_user_id uuid, p_action text DEFAULT 'view')
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  fp record;
BEGIN
  IF p_post_id IS NULL OR p_post_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN false;
  END IF;
  SELECT id, room_id, context_type, context_id, visibility, is_deleted, author_user_id
    INTO fp FROM public.feed_posts WHERE id = p_post_id::uuid;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  IF NOT ((NOT fp.is_deleted AND public.feed_post_readable(fp.room_id, fp.context_type, fp.context_id, fp.visibility, p_user_id))
          OR (p_user_id IS NOT NULL AND fp.author_user_id = p_user_id)) THEN
    RETURN false;
  END IF;
  IF p_action = 'reply' AND fp.room_id IS NOT NULL THEN
    RETURN public.room_allows(fp.room_id, p_user_id, 'reply');
  END IF;
  RETURN true;
END;
$$;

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
      WHEN 'QUEST' THEN EXISTS (SELECT 1 FROM public.quest_participants WHERE quest_id = p.entity_id AND user_id = p_user_id)
                     OR EXISTS (SELECT 1 FROM public.quests WHERE id = p.entity_id AND created_by_user_id = p_user_id)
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

CREATE OR REPLACE FUNCTION public.request_guild_link(
  p_guild_id uuid, p_entity_type text, p_entity_id uuid, p_link_type text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_guild_side boolean := public.is_guild_admin(p_guild_id, auth.uid());
  v_entity_side boolean := public.is_my_entity(p_entity_type, p_entity_id);
  v_guild_name text;
  v_entity_name text;
  v_has_responsible boolean := false;
  v_side text;
  v_status text;
  v_link guild_entity_links%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT (v_guild_side OR v_entity_side) THEN
    RAISE EXCEPTION 'Only an admin of the guild or of the entity can link them' USING ERRCODE = '42501';
  END IF;

  SELECT name INTO v_guild_name FROM guilds WHERE id = p_guild_id AND coalesce(is_deleted, false) = false;
  IF v_guild_name IS NULL THEN RAISE EXCEPTION 'Guild not found'; END IF;

  IF p_entity_type = 'GUILD' THEN
    SELECT g.name, g.created_by_user_id IS NOT NULL
        OR EXISTS (SELECT 1 FROM guild_members gm WHERE gm.guild_id = g.id AND gm.role = 'ADMIN'::guild_member_role)
        OR EXISTS (SELECT 1 FROM guild_admin_entities e WHERE e.guild_id = g.id)
      INTO v_entity_name, v_has_responsible
      FROM guilds g WHERE g.id = p_entity_id AND coalesce(g.is_deleted, false) = false;
  ELSIF p_entity_type = 'COMPANY' THEN
    SELECT c.name, EXISTS (SELECT 1 FROM company_members cm WHERE cm.company_id = c.id AND upper(cm.role) IN ('ADMIN', 'OWNER'))
      INTO v_entity_name, v_has_responsible
      FROM companies c WHERE c.id = p_entity_id AND coalesce(c.is_deleted, false) = false;
  ELSIF p_entity_type = 'TERRITORY' THEN
    SELECT name INTO v_entity_name FROM territories WHERE id = p_entity_id AND coalesce(is_deleted, false) = false;
  END IF;
  IF v_entity_name IS NULL THEN RAISE EXCEPTION 'Entity not found'; END IF;

  v_side := CASE WHEN v_guild_side THEN 'guild' ELSE 'entity' END;
  -- Validé tout de suite si la personne est responsable des deux côtés, ou si l'entité n'a pas de responsable.
  v_status := CASE WHEN v_guild_side AND (v_entity_side OR NOT v_has_responsible) THEN 'validated' ELSE 'pending' END;

  INSERT INTO guild_entity_links (guild_id, entity_type, entity_id, link_type, status, requested_by, created_by)
  VALUES (p_guild_id, p_entity_type, p_entity_id, p_link_type, v_status, v_side, auth.uid())
  ON CONFLICT (guild_id, entity_type, entity_id, link_type) DO NOTHING
  RETURNING * INTO v_link;

  IF v_link.id IS NULL THEN
    SELECT * INTO v_link FROM guild_entity_links
      WHERE guild_id = p_guild_id AND entity_type = p_entity_type AND entity_id = p_entity_id AND link_type = p_link_type
      FOR UPDATE;
    -- Suspendu par la guilde : seul un admin de la guilde peut le rétablir (decide_guild_link).
    IF v_link.status = 'suspended' THEN RAISE EXCEPTION 'This link is suspended' USING ERRCODE = '42501'; END IF;
    IF v_link.status = 'validated' AND (v_link.ends_at IS NULL OR v_link.ends_at > now()) THEN RETURN 'validated'; END IF;
    IF v_link.status = 'pending' THEN
      -- L'autre côté avait déjà demandé ce lien : les deux sont d'accord.
      IF v_status <> 'validated' AND v_link.requested_by = v_side THEN RETURN 'pending'; END IF;
      UPDATE guild_entity_links SET status = 'validated' WHERE id = v_link.id;
      v_status := 'validated';
    ELSE
      -- Lien arrivé à sa fin : nouvelle demande, détachée du pack d'origine.
      UPDATE guild_entity_links
        SET status = v_status, requested_by = v_side, created_by = auth.uid(), ends_at = NULL,
            source_user_id = NULL, source_plan_code = NULL
        WHERE id = v_link.id;
    END IF;
  END IF;

  IF v_side = 'guild' THEN
    PERFORM notify_entity_admins(p_entity_type, p_entity_id,
      CASE WHEN v_status = 'pending' THEN 'GUILD_LINK_REQUESTED' ELSE 'GUILD_LINK_VALIDATED' END,
      CASE WHEN v_status = 'pending' THEN 'Demande de lien' ELSE 'Lien validé' END,
      CASE WHEN v_status = 'pending' THEN '« ' || v_guild_name || ' » propose de relier « ' || v_entity_name || ' » à sa communauté.'
           ELSE '« ' || v_entity_name || ' » est maintenant reliée à « ' || v_guild_name || ' ».' END);
  ELSE
    PERFORM notify_entity_admins('GUILD', p_guild_id,
      CASE WHEN v_status = 'pending' THEN 'GUILD_LINK_REQUESTED' ELSE 'GUILD_LINK_VALIDATED' END,
      CASE WHEN v_status = 'pending' THEN 'Demande de lien' ELSE 'Lien validé' END,
      CASE WHEN v_status = 'pending' THEN '« ' || v_entity_name || ' » demande à être reliée à « ' || v_guild_name || ' ».'
           ELSE '« ' || v_entity_name || ' » est maintenant reliée à « ' || v_guild_name || ' ».' END);
  END IF;
  RETURN v_status;
END $$;

CREATE OR REPLACE FUNCTION public.decide_guild_link(p_link_id uuid, p_action text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_link guild_entity_links%ROWTYPE;
  v_guild_side boolean;
  v_entity_side boolean;
  v_allowed boolean;
BEGIN
  SELECT * INTO v_link FROM guild_entity_links WHERE id = p_link_id FOR UPDATE;
  v_guild_side := v_link.id IS NOT NULL AND public.is_guild_admin(v_link.guild_id, auth.uid());
  v_entity_side := v_link.id IS NOT NULL AND public.is_my_entity(v_link.entity_type, v_link.entity_id);
  IF auth.uid() IS NULL OR NOT (v_guild_side OR v_entity_side) THEN
    RAISE EXCEPTION 'Link not found' USING ERRCODE = '42501';
  END IF;

  v_allowed := CASE p_action
    WHEN 'accept' THEN v_link.status = 'pending'
      AND CASE v_link.requested_by WHEN 'guild' THEN v_entity_side ELSE v_guild_side END
    WHEN 'suspend' THEN v_guild_side AND v_link.status = 'validated'
    WHEN 'resume' THEN v_guild_side AND v_link.status = 'suspended'
    -- Une entité suspendue ne peut pas effacer son lien pour en redemander un neuf.
    WHEN 'remove' THEN NOT v_link.from_pack AND (v_guild_side OR v_link.status <> 'suspended')
    ELSE false
  END;
  IF NOT v_allowed THEN RAISE EXCEPTION 'This action is not allowed on this link' USING ERRCODE = '42501'; END IF;

  IF p_action = 'remove' THEN
    DELETE FROM guild_entity_links WHERE id = p_link_id;
    RETURN;
  END IF;
  UPDATE guild_entity_links SET status = CASE WHEN p_action = 'suspend' THEN 'suspended' ELSE 'validated' END WHERE id = p_link_id;

  IF p_action = 'accept' THEN
    IF v_link.requested_by = 'guild' THEN
      PERFORM notify_entity_admins('GUILD', v_link.guild_id, 'GUILD_LINK_VALIDATED', 'Lien validé', 'Votre demande de lien a été acceptée.');
    ELSE
      PERFORM notify_entity_admins(v_link.entity_type, v_link.entity_id, 'GUILD_LINK_VALIDATED', 'Lien validé', 'Votre demande de lien a été acceptée.');
    END IF;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.can_decide_suggestion(p_guild_id uuid, p_entity_type text, p_entity_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND coalesce(public.is_my_entity(p_entity_type, p_entity_id) OR public.has_role(auth.uid(), 'admin')
    OR EXISTS (SELECT 1 FROM guilds g WHERE p_entity_type = 'GUILD' AND g.id = p_entity_id AND g.auto_created_by_agent_id IS NOT NULL
               AND g.claimed_at IS NULL AND public.can_manage_agent(g.auto_created_by_agent_id, auth.uid()))
    OR (public.is_guild_admin(p_guild_id, auth.uid()) AND EXISTS (
        SELECT 1 FROM guild_entity_links l WHERE l.guild_id = p_guild_id AND l.entity_type = p_entity_type AND l.entity_id = p_entity_id
          AND l.status = 'validated' AND (l.ends_at IS NULL OR l.ends_at > now()))), false)
$$;

CREATE OR REPLACE FUNCTION public.suggest_entity_details(
  p_guild_id uuid, p_entity_type text, p_entity_id uuid, p_territory_id uuid DEFAULT NULL, p_kind text DEFAULT NULL)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_territory uuid := p_territory_id; v_kind text := p_kind; m record; v_known boolean;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501'; END IF;
  IF public.entity_kind(p_entity_type, p_entity_id) IS NULL
     OR (v_territory IS NOT NULL AND NOT EXISTS (SELECT 1 FROM territories WHERE id = v_territory AND NOT coalesce(is_deleted, false)))
     OR (v_kind IS NOT NULL AND (org_type_of_kind(v_kind) IS NULL OR v_kind = 'autre')) THEN
    RAISE EXCEPTION 'Entity not found' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO m FROM public.entity_missing(p_entity_type, p_entity_id);
  IF NOT m.territory THEN v_territory := NULL; END IF;
  IF NOT m.kind THEN v_kind := NULL; END IF;
  IF v_territory IS NULL AND v_kind IS NULL THEN RETURN 'known'; END IF;
  IF public.is_my_entity(p_entity_type, p_entity_id) THEN
    PERFORM public.fill_entity(p_entity_type, p_entity_id, v_territory, v_kind);
    RETURN 'saved';
  END IF;
  v_known := EXISTS (SELECT 1 FROM entity_suggestions WHERE entity_type = p_entity_type AND entity_id = p_entity_id AND user_id = v_uid AND status = 'pending');
  INSERT INTO entity_suggestions (guild_id, entity_type, entity_id, user_id, territory_id, org_kind)
  VALUES (p_guild_id, p_entity_type, p_entity_id, v_uid, v_territory, v_kind)
  ON CONFLICT (entity_type, entity_id, user_id) WHERE status = 'pending' DO UPDATE SET
    territory_id = EXCLUDED.territory_id, org_kind = EXCLUDED.org_kind, guild_id = EXCLUDED.guild_id;
  IF v_known THEN RETURN 'pending'; END IF; -- déjà prévenus
  INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id, deep_link_url)
  SELECT x.user_id, 'ENTITY_DETAILS_SUGGESTED', 'Fiche à compléter', 'Une personne propose de compléter la fiche « ' || coalesce(
      (SELECT name FROM guilds WHERE p_entity_type = 'GUILD' AND id = p_entity_id), (SELECT name FROM companies WHERE p_entity_type = 'COMPANY' AND id = p_entity_id), '?') || ' ».',
    'GUILD', p_guild_id::text, '/rejoindre/' || p_guild_id
  FROM (
    SELECT gm.user_id FROM guild_members gm WHERE gm.role = 'ADMIN' AND ((p_entity_type = 'GUILD' AND gm.guild_id = p_entity_id)
      OR (gm.guild_id = p_guild_id AND EXISTS (SELECT 1 FROM guild_entity_links l WHERE l.guild_id = p_guild_id AND l.entity_type = p_entity_type
          AND l.entity_id = p_entity_id AND l.status = 'validated' AND (l.ends_at IS NULL OR l.ends_at > now()))))
    UNION
    SELECT cm.user_id FROM company_members cm WHERE p_entity_type = 'COMPANY' AND cm.company_id = p_entity_id AND upper(cm.role) IN ('ADMIN', 'OWNER')
  ) x WHERE x.user_id <> v_uid;
  RETURN 'pending';
END $$;

DROP FUNCTION IF EXISTS public.quest_accepts_writes(uuid, uuid);
DROP FUNCTION IF EXISTS public.can_read_quest_task(uuid, text, uuid);
DROP FUNCTION IF EXISTS public.quest_member_level(uuid, uuid);
DROP FUNCTION IF EXISTS public.quest_register_level(uuid, uuid);
DROP FUNCTION IF EXISTS public.quest_primary_guild_of(uuid, text, text);
DROP INDEX IF EXISTS public.uq_quest_subtasks_external;
ALTER TABLE public.quest_subtasks DROP COLUMN IF EXISTS visibility, DROP COLUMN IF EXISTS external_source, DROP COLUMN IF EXISTS external_ref;
ALTER TABLE public.quest_needs DROP COLUMN IF EXISTS is_public;
ALTER TABLE public.quest_participants DROP COLUMN IF EXISTS access_level, DROP COLUMN IF EXISTS ends_at;
ALTER TABLE public.quests DROP COLUMN IF EXISTS class_id, DROP COLUMN IF EXISTS closed_at;
DROP TABLE IF EXISTS public.guild_quest_classes;
GRANT EXECUTE ON FUNCTION public.my_quest_access(uuid) TO anon, authenticated;
