-- Une réponse à un besoin payée en crédits ne compte pas comme contribution (décision de PA, 2026-12-29).
--
-- Quand les responsables acceptent une réponse qui demande des crédits, ceux-ci sont pris sur le séquestre de la quête
-- et versés aux personnes qui répondent (decide_quest_proposal). La tâche née de cette réponse
-- (quest_subtask_need_links, 20270119600000) se cochait ensuite comme les autres et écrivait en plus une contribution
-- en temps, donc des $CTG (émis à la vérification, +1 par sous-tâche liée) et une part du partage de la quête :
-- la même aide était payée deux fois.
--   • subtask_paid_in_credits(sous-tâche) : vrai quand la sous-tâche est née d'une réponse acceptée qui demandait des
--     crédits (requested_credits > 0). Une réponse en euros ou sans montant compte toujours.
--   • validate_compensation_status, fonction du déclencheur BEFORE INSERT OR UPDATE déjà posé sur contribution_logs
--     (20260310175119) : à l'insertion, une contribution liée à une telle sous-tâche est écartée sans erreur
--     (RETURN NULL), quel que soit le chemin (coche, page de la quête, assistant, clôture, insertion directe). Seule la
--     fonction est reprise : le déclencheur ne change pas et aucune table n'est verrouillée.
--   • close_quest ne compte plus ces tâches dans les contributions qu'elle annonce.
-- Les écrans (Mon espace, page de la quête, outil MCP complete_my_subtask) vérifient avant d'écrire et le disent.
-- Les contributions déjà écrites pour ces tâches restent : les retirer est une décision à part.
-- Retour en arrière : supabase/rollbacks/20270119700000_paid_need_response_no_contribution.sql.

SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.subtask_paid_in_credits(p_subtask_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p_subtask_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM quest_subtask_need_links l
    JOIN quest_proposals p ON p.id = l.proposal_id
    WHERE l.subtask_id = p_subtask_id AND p.status = 'ACCEPTED' AND coalesce(p.requested_credits, 0) > 0)
$$;
REVOKE ALL ON FUNCTION public.subtask_paid_in_credits(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.subtask_paid_in_credits(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.validate_compensation_status()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.compensation_status NOT IN ('pending', 'partial', 'compensated') THEN
    RAISE EXCEPTION 'Invalid compensation_status: %. Must be one of: pending, partial, compensated', NEW.compensation_status;
  END IF;
  -- Réponse payée en crédits : sa tâche n'écrit pas de contribution (PA, 2026-12-29).
  IF TG_OP = 'INSERT' AND NEW.subtask_id IS NOT NULL AND public.subtask_paid_in_credits(NEW.subtask_id) THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END;
$$;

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
      -- Une tâche née d'une réponse payée en crédits n'est pas une contribution (PA, 2026-12-29).
      IF NOT public.subtask_paid_in_credits(t.id) AND NOT EXISTS (SELECT 1 FROM contribution_logs c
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

  RETURN jsonb_build_object('validated', v_validated, 'blocked', v_blocked, 'contributions', v_logs);
END $$;
REVOKE ALL ON FUNCTION public.close_quest(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.close_quest(uuid, text) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
