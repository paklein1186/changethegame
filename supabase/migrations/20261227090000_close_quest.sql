-- Clôturer une quête d'un geste (demande de PA du 2026-12-04).
-- Ses responsables choisissent pour les sous-tâches qui ne sont pas faites :
--   « validate » : toutes validées, elles passent à faites et leurs porteurs reçoivent la contribution habituelle
--                  (celle de l'écran quand on coche une tâche : une demi-journée pondérée par la tâche, une seule fois) ;
--   « block »    : toutes bloquées, elles restent non faites et se figent avec la quête (l'écran les dit « bloquées »).
-- Les tâches synchronisées depuis le site d'une guilde ne bougent pas : le site en reste maître (guild-quest-sync).
-- Une tâche sans porteur passe à faite sans contribution : personne ne l'a portée, et la personne qui clôt ne
-- l'a pas forcément faite.
-- La quête passe à COMPLETED ; quests_class_and_closure date la clôture (closed_at).
-- Retour en arrière : supabase/rollbacks/20261227090000_close_quest.sql.

CREATE OR REPLACE FUNCTION public.close_quest(p_quest_id uuid, p_remaining text DEFAULT 'block')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  q record;
  t record;
  v_person uuid;
  v_weight numeric;
  v_validated jsonb := '[]'::jsonb;
  v_blocked int := 0;
  v_synced int := 0;
  v_logs int := 0;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Connexion requise' USING ERRCODE = '42501'; END IF;
  IF p_remaining IS NULL OR p_remaining NOT IN ('validate', 'block') THEN
    RAISE EXCEPTION 'Choix attendu pour les sous-tâches : validate ou block' USING ERRCODE = '22023';
  END IF;
  SELECT id, status, closed_at, guild_id, is_deleted INTO q FROM quests WHERE id = p_quest_id FOR UPDATE;
  IF NOT FOUND OR q.is_deleted THEN RAISE EXCEPTION 'Quête introuvable' USING ERRCODE = 'P0002'; END IF;
  IF NOT (public.is_quest_admin(p_quest_id, v_uid) OR public.is_platform_superadmin(v_uid)) THEN
    RAISE EXCEPTION 'Seuls les responsables de la quête la clôturent' USING ERRCODE = '42501';
  END IF;
  IF q.closed_at IS NOT NULL OR q.status::text IN ('COMPLETED', 'CANCELLED') THEN
    RAISE EXCEPTION 'Cette quête est déjà close' USING ERRCODE = '22023';
  END IF;

  FOR t IN SELECT * FROM quest_subtasks
           WHERE quest_id = p_quest_id AND coalesce(status, '') <> 'DONE'
           ORDER BY created_at, id FOR UPDATE LOOP
    IF t.external_source IS NOT NULL THEN v_synced := v_synced + 1; CONTINUE; END IF;
    IF p_remaining = 'block' THEN v_blocked := v_blocked + 1; CONTINUE; END IF;

    UPDATE quest_subtasks SET status = 'DONE' WHERE id = t.id;
    v_weight := coalesce(nullif(t.contribution_weight, 0), 1);
    -- Porteurs : la liste, sinon l'ancienne colonne ; une personne une fois.
    FOR v_person IN
      SELECT DISTINCT p FROM (
        SELECT x::uuid AS p FROM unnest(coalesce(t.assignee_user_ids::text[], '{}')) AS x
        WHERE x ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        UNION SELECT t.assignee_user_id
      ) s WHERE p IS NOT NULL
    LOOP
      IF NOT EXISTS (SELECT 1 FROM contribution_logs c
                     WHERE c.quest_id = p_quest_id AND c.user_id = v_person AND c.subtask_id = t.id) THEN
        INSERT INTO contribution_logs (user_id, quest_id, guild_id, subtask_id, contribution_type, title, task_type,
                                       half_days, base_units, weight_factor, weighted_units, ip_licence)
        VALUES (v_person, p_quest_id, q.guild_id, t.id, 'TIME', left('✓ ' || coalesce(t.title, ''), 200), 'general',
                1, 1, v_weight, v_weight, 'CC-BY-SA');
        v_logs := v_logs + 1;
      END IF;
    END LOOP;
    v_validated := v_validated || jsonb_build_object(
      'id', t.id, 'title', t.title, 'credit_reward', coalesce(t.credit_reward, 0),
      'people', (SELECT coalesce(jsonb_agg(DISTINCT p), '[]'::jsonb) FROM (
        SELECT x AS p FROM unnest(coalesce(t.assignee_user_ids::text[], '{}')) AS x
        WHERE x ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        UNION SELECT t.assignee_user_id::text) s WHERE p IS NOT NULL));
  END LOOP;

  UPDATE quests SET status = 'COMPLETED' WHERE id = p_quest_id;

  RETURN jsonb_build_object('validated', v_validated, 'blocked', v_blocked, 'synced', v_synced, 'contributions', v_logs);
END $$;

REVOKE ALL ON FUNCTION public.close_quest(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.close_quest(uuid, text) TO authenticated, service_role;
NOTIFY pgrst, 'reload schema';
