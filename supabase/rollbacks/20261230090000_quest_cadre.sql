-- Retour en arrière de 20261230090000_quest_cadre.sql : cadre pour rejoindre une quête.
-- Efface les cadres publiés, le mode d'entrée, l'intention, l'édition et l'acceptation du cadre au registre, et remet
-- les fonctions d'avant (écriture, garde du registre, tâches, demandes d'accès).

DROP POLICY IF EXISTS "Quest access: write subtasks" ON public.quest_subtasks;
DROP POLICY IF EXISTS "Quest access: update subtasks" ON public.quest_subtasks;
DROP POLICY IF EXISTS "Quest access: vote" ON public.decision_poll_votes;
DROP POLICY IF EXISTS "Quest access: change vote" ON public.decision_poll_votes;
DROP POLICY IF EXISTS "Quest access: withdraw vote" ON public.decision_poll_votes;

DROP FUNCTION IF EXISTS public.set_quest_entry_mode(uuid, text);
DROP FUNCTION IF EXISTS public.publish_quest_cadre(uuid, text, jsonb, text[], integer);
DROP FUNCTION IF EXISTS public.quest_cadre(uuid);
DROP FUNCTION IF EXISTS public.join_quest(uuid, integer, text);
DROP FUNCTION IF EXISTS public.accept_quest_cadre(uuid, integer);
DROP FUNCTION IF EXISTS public.set_quest_intention(uuid, text);
DROP FUNCTION IF EXISTS public.decide_quest_join(uuid, boolean);
DROP FUNCTION IF EXISTS public.set_quest_member_edit(uuid, uuid, boolean);
DROP FUNCTION IF EXISTS public.quest_cadre_members(uuid);
DROP FUNCTION IF EXISTS public.quest_cadre_require_admin(uuid);
DROP FUNCTION IF EXISTS public.quest_cadre_check_intention(text);
DROP FUNCTION IF EXISTS public.decision_poll_quest_id(uuid);

-- Fonctions d'avant (elles ne lisent plus la lecture seule).
CREATE OR REPLACE FUNCTION public.quest_accepts_writes(_quest_id uuid, _user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.quests q WHERE q.id = _quest_id AND q.closed_at IS NULL)
      OR public.is_quest_admin(_quest_id, _user_id)
      OR public.is_platform_superadmin(_user_id)
$$;

CREATE OR REPLACE FUNCTION public.guard_quest_participant()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR public.is_platform_superadmin(v_uid) OR public.is_quest_admin(NEW.quest_id, v_uid) THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF upper(coalesce(NEW.role::text, '')) IN ('ADMIN', 'OWNER', 'HOST', 'CO_HOST') THEN
      RAISE EXCEPTION 'Seuls les responsables de la quête donnent un rôle d''administration' USING ERRCODE = '42501';
    END IF;
    -- Rejoindre seul : contributeur (ou suivi) ; inviter quelqu'un sans être responsable : même chose.
    NEW.access_level := CASE WHEN NEW.access_level = 'suivi' THEN 'suivi' ELSE 'contributeur' END;
    NEW.ends_at := NULL;
    RETURN NEW;
  END IF;
  IF (NEW.quest_id, NEW.user_id, NEW.role, NEW.access_level, NEW.ends_at)
     IS DISTINCT FROM (OLD.quest_id, OLD.user_id, OLD.role, OLD.access_level, OLD.ends_at) THEN
    RAISE EXCEPTION 'Seuls les responsables de la quête changent le rôle, le niveau ou la date de fin' USING ERRCODE = '42501';
  END IF;
  -- Une candidature ne s'accepte pas elle-même ; on peut seulement se retirer.
  IF NEW.status IS DISTINCT FROM OLD.status
     AND upper(coalesce(NEW.status, 'ACTIVE')) IN ('ACTIVE', 'ACCEPTED', 'APPROVED', 'COMPLETED', 'INVITED') THEN
    RAISE EXCEPTION 'Seuls les responsables de la quête acceptent une participation' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.take_quest_task(p_subtask_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  t record;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Connexion requise' USING ERRCODE = '42501'; END IF;
  SELECT s.*, q.closed_at, q.is_deleted AS quest_deleted INTO t
  FROM quest_subtasks s JOIN quests q ON q.id = s.quest_id WHERE s.id = p_subtask_id FOR UPDATE OF s;
  IF NOT FOUND OR t.quest_deleted OR NOT public.can_read_quest_task(t.quest_id, t.visibility, v_uid) THEN
    RAISE EXCEPTION 'Tâche introuvable' USING ERRCODE = 'P0002';
  END IF;
  IF coalesce(t.visibility, '') <> 'ouverte' THEN RAISE EXCEPTION 'Cette tâche n''est pas ouverte' USING ERRCODE = '42501'; END IF;
  IF t.status = 'DONE' OR t.closed_at IS NOT NULL THEN RAISE EXCEPTION 'Cette tâche est close' USING ERRCODE = '22023'; END IF;
  IF v_uid::text = ANY (coalesce(t.assignee_user_ids::text[], '{}')) THEN RETURN; END IF;
  UPDATE quest_subtasks
    SET assignee_user_ids = array_append(coalesce(assignee_user_ids, '{}'), v_uid::text),
        assignee_user_id = coalesce(assignee_user_id, v_uid),
        updated_at = now()
    WHERE id = p_subtask_id;
END $$;

CREATE OR REPLACE FUNCTION public.log_task_hours(p_subtask_id uuid, p_hours numeric, p_note text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  t record;
  v_half numeric;
  v_id uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Connexion requise' USING ERRCODE = '42501'; END IF;
  IF p_hours IS NULL OR p_hours <= 0 OR p_hours > 24 THEN RAISE EXCEPTION 'Entre 0 et 24 heures' USING ERRCODE = '22023'; END IF;
  SELECT s.*, q.guild_id AS quest_guild INTO t FROM quest_subtasks s JOIN quests q ON q.id = s.quest_id
  WHERE s.id = p_subtask_id AND NOT q.is_deleted;
  IF NOT FOUND OR NOT (t.assignee_user_id = v_uid OR v_uid::text = ANY (coalesce(t.assignee_user_ids::text[], '{}'))) THEN
    RAISE EXCEPTION 'Seule une personne assignée à la tâche y déclare des heures' USING ERRCODE = '42501';
  END IF;
  v_half := round(p_hours / 4, 2);
  INSERT INTO contribution_logs (user_id, quest_id, guild_id, subtask_id, contribution_type, title, description,
                                 task_type, hours_logged, half_days, base_units, weight_factor, weighted_units, status, ip_licence)
  VALUES (v_uid, t.quest_id, t.quest_guild, t.id, 'TIME', left(t.title, 200), nullif(btrim(coalesce(p_note, '')), ''),
          'general', p_hours, v_half, v_half, coalesce(nullif(t.contribution_weight, 0), 1),
          v_half * coalesce(nullif(t.contribution_weight, 0), 1), 'pending', 'CC-BY-SA')
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION public.request_quest_access(p_quest_id uuid, p_message text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_level text;
  v_mode text;
  v_title text;
  v_name text;
  v_id uuid;
  v_admins uuid[];
  v_relay boolean := false;
  v_n integer;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501'; END IF;
  IF length(coalesce(p_message, '')) > 1000 THEN RAISE EXCEPTION 'Message too long'; END IF;
  SELECT title INTO v_title FROM quests WHERE id = p_quest_id AND is_deleted = false AND coalesce(is_draft, false) = false;
  IF NOT FOUND THEN RAISE EXCEPTION 'Quest not found'; END IF;
  v_level := public.quest_access_level(p_quest_id, v_uid);
  IF v_level = 'full' THEN RETURN jsonb_build_object('already', true); END IF;
  v_mode := public.quest_effective_access(p_quest_id)->>'mode';
  IF v_mode = 'hidden' OR v_level = 'none' THEN RAISE EXCEPTION 'Quest not found'; END IF;

  SELECT id INTO v_id FROM quest_access_requests WHERE quest_id = p_quest_id AND user_id = v_uid AND status = 'pending';
  IF v_id IS NOT NULL THEN
    UPDATE quest_access_requests SET message = nullif(btrim(coalesce(p_message, '')), '') WHERE id = v_id;
    RETURN jsonb_build_object('request_id', v_id, 'updated', true, 'notified', 0);
  END IF;
  INSERT INTO quest_access_requests (quest_id, user_id, message)
  VALUES (p_quest_id, v_uid, nullif(btrim(coalesce(p_message, '')), ''))
  RETURNING id INTO v_id;

  v_admins := public.quest_admin_user_ids(p_quest_id);
  IF coalesce(cardinality(array_remove(v_admins, v_uid)), 0) = 0 THEN
    v_relay := true;
    SELECT coalesce(array_agg(DISTINCT ur.user_id), '{}') INTO v_admins FROM user_roles ur WHERE ur.role::text IN ('admin', 'superadmin');
  END IF;
  SELECT name INTO v_name FROM profiles WHERE user_id = v_uid;
  v_n := public.notify_quest_access(v_admins, 'QUEST_ACCESS_REQUEST',
    CASE WHEN v_relay THEN 'Demande d''accès à une quête sans admin' ELSE 'Demande d''accès à votre quête' END,
    coalesce(v_name, 'Quelqu''un') || ' demande l''accès à « ' || v_title || ' »'
      || CASE WHEN nullif(btrim(coalesce(p_message, '')), '') IS NOT NULL THEN ' : ' || left(btrim(p_message), 200) ELSE '' END,
    p_quest_id, '/quests/' || p_quest_id || '/settings?tab=access');
  RETURN jsonb_build_object('request_id', v_id, 'updated', false, 'notified', v_n, 'relayed_to_platform', v_relay);
END;
$$;

CREATE OR REPLACE FUNCTION public.quest_access_admin_view(p_quest_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT (public.is_quest_admin(p_quest_id, auth.uid()) OR public.is_platform_superadmin(auth.uid())) THEN
    RAISE EXCEPTION 'Only the quest admins can see this' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'requests', coalesce((SELECT jsonb_agg(jsonb_build_object('id', r.id, 'user_id', r.user_id, 'name', p.name,
                  'avatar_url', p.avatar_url, 'message', r.message, 'created_at', r.created_at) ORDER BY r.created_at)
                FROM quest_access_requests r LEFT JOIN profiles p ON p.user_id = r.user_id
                WHERE r.quest_id = p_quest_id AND r.status = 'pending'), '[]'::jsonb),
    'grants', coalesce((SELECT jsonb_agg(jsonb_build_object('id', g.id, 'user_id', g.user_id, 'name', p.name,
                  'avatar_url', p.avatar_url, 'note', g.note, 'created_at', g.created_at, 'expires_at', g.expires_at)
                  ORDER BY g.created_at DESC)
                FROM quest_access_grants g LEFT JOIN profiles p ON p.user_id = g.user_id
                WHERE g.quest_id = p_quest_id AND g.revoked_at IS NULL
                  AND (g.expires_at IS NULL OR g.expires_at > now())), '[]'::jsonb));
END;
$$;

CREATE OR REPLACE FUNCTION public.my_quest_access(p_quest_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'level', public.quest_access_level(p_quest_id, auth.uid()),
    'quest_level', public.quest_member_level(p_quest_id, auth.uid()),
    'is_admin', public.is_quest_admin(p_quest_id, auth.uid()) OR public.is_platform_superadmin(auth.uid()),
    'effective', public.quest_effective_access(p_quest_id),
    'access_mode', (SELECT q.access_mode FROM public.quests q WHERE q.id = p_quest_id),
    'pending_request', EXISTS (SELECT 1 FROM public.quest_access_requests r
                               WHERE r.quest_id = p_quest_id AND r.user_id = auth.uid() AND r.status = 'pending'),
    'has_grant', EXISTS (SELECT 1 FROM public.quest_access_grants g
                         WHERE g.quest_id = p_quest_id AND g.user_id = auth.uid() AND g.revoked_at IS NULL))
$$;

DROP FUNCTION IF EXISTS public.quest_member_read_only(uuid, uuid);
DROP FUNCTION IF EXISTS public.quest_entry_mode(uuid);
DROP TABLE IF EXISTS public.quest_cadres;
DROP FUNCTION IF EXISTS public.guard_quest_cadre();
DROP FUNCTION IF EXISTS public.quest_current_cadre_version(uuid);
DROP FUNCTION IF EXISTS public.quest_cadre_modalites_ok(jsonb);
DROP FUNCTION IF EXISTS public.quest_cadre_names_ok(text[]);

ALTER TABLE public.quests DROP COLUMN IF EXISTS entry_mode;
ALTER TABLE public.quest_participants
  DROP COLUMN IF EXISTS intention,
  DROP COLUMN IF EXISTS can_edit,
  DROP COLUMN IF EXISTS cadre_version,
  DROP COLUMN IF EXISTS cadre_accepted_at,
  DROP COLUMN IF EXISTS edit_waiver_version;
ALTER TABLE public.quest_access_requests
  DROP COLUMN IF EXISTS intention,
  DROP COLUMN IF EXISTS cadre_version;

NOTIFY pgrst, 'reload schema';
