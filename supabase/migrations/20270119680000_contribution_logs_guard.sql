-- Contributions : la personne qui contribue ne se vérifie plus elle-même et ne change plus sa valeur.
--
-- Constaté le 2026-12-29 (décision de PA le même jour : fermer). La règle « User or verifier can update contributions »
-- (20260226190453) laissait la personne qui a contribué modifier toute sa ligne : statut « verified », valeur
-- (fmv_input, demi-journées, difficulté), montant déjà compensé, sous-tâche (et chaque nouvelle sous-tâche lui
-- rapportait 1 $CTG par trg_credit_linked_subtask_contribution). À l'insertion, rien n'empêchait non plus d'écrire
-- directement status = 'verified', verified_by_user_id ou coins_compensated. Aucun $CTG de vérification n'était émis
-- (emit_ctg_for_contribution exige un vérificateur différent), mais la part de chacun dans le camembert et dans une
-- distribution proportionnelle pouvait être faussée.
--
-- Sans verrou sur contribution_logs (aucune règle, colonne ni déclencheur touchés) : seuls les droits changent.
--   1. Les comptes connectés n'ont plus le droit UPDATE sur contribution_logs, et INSERT seulement sur les colonnes
--      que les écrans envoient (statut, vérification, valeur calculée, compensation, signaux et compteurs exclus).
--      Le service (fonctions serveur) garde ses droits.
--   2. Les trois écritures légitimes passent par la base :
--      - verify_contribution : un responsable de la quête (is_quest_admin), sa créatrice, un admin de sa guilde ou un
--        superadmin, jamais la personne elle-même ;
--      - apply_contribution_review : après son vote, un membre de la quête (autre que la personne) fait vérifier la
--        contribution quand les approbations de membres atteignent le quorum de la quête (features_config.ocu.
--        review_quorum, 1 par défaut), ou la conteste si elle n'est pas encore vérifiée ;
--      - submit_quest_contribution : une contribution déclarée « en attente » de relecture (l'écran « Déclarer une
--        contribution »), au nom de l'appelant, dans une quête qui accepte ses écritures.
--   Les $CTG de vérification restent décidés par emit_ctg_for_contribution (déclencheur inchangé).
-- Retour en arrière : supabase/rollbacks/20270119680000_contribution_logs_guard.sql.

SET LOCAL lock_timeout = '5s';

-- 1. Droits
REVOKE INSERT, UPDATE ON public.contribution_logs FROM anon, authenticated;
GRANT INSERT (user_id, quest_id, subtask_id, guild_id, territory_id, contribution_type, title, description,
              deliverable_url, role, hours_logged, ip_licence, task_type, half_days, base_units, weight_factor,
              weighted_units, fmv_input, difficulty, cash_multiplier, evidence_url)
  ON public.contribution_logs TO authenticated;

-- 2a. Vérifier une contribution.
CREATE OR REPLACE FUNCTION public.verify_contribution(p_contribution_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  c record;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Sign in to verify contributions' USING ERRCODE = '42501'; END IF;
  SELECT cl.id, cl.user_id, cl.quest_id, cl.guild_id, cl.status::text AS status,
         q.created_by_user_id AS creator, q.guild_id AS quest_guild
    INTO c
  FROM contribution_logs cl LEFT JOIN quests q ON q.id = cl.quest_id
  WHERE cl.id = p_contribution_id
  FOR UPDATE OF cl;
  IF NOT FOUND THEN RAISE EXCEPTION 'Contribution not found' USING ERRCODE = '22023'; END IF;
  IF c.user_id = v_caller OR NOT (
       public.is_platform_superadmin(v_caller)
       OR (c.quest_id IS NOT NULL AND (public.is_quest_admin(c.quest_id, v_caller) OR c.creator = v_caller
                                      OR (c.quest_guild IS NOT NULL AND public.is_guild_admin(c.quest_guild, v_caller))))
       OR (c.quest_id IS NULL AND c.guild_id IS NOT NULL AND public.is_guild_admin(c.guild_id, v_caller))) THEN
    RAISE EXCEPTION 'Only the quest''s leads verify someone else''s contribution' USING ERRCODE = '42501';
  END IF;
  IF c.status = 'verified' THEN RETURN jsonb_build_object('status', 'verified', 'already_done', true); END IF;
  UPDATE contribution_logs SET status = 'verified', verified_by_user_id = v_caller, verified_at = now()
  WHERE id = p_contribution_id;
  RETURN jsonb_build_object('status', 'verified', 'already_done', false);
END $$;

-- 2b. Appliquer la relecture par les pairs, après le vote de l'appelant.
CREATE OR REPLACE FUNCTION public.apply_contribution_review(p_contribution_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  c record;
  v_vote text;
  v_quorum integer;
  v_approvals integer;
  v_status text;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Sign in to review contributions' USING ERRCODE = '42501'; END IF;
  SELECT cl.id, cl.user_id, cl.quest_id, cl.status::text AS status, q.features_config
    INTO c
  FROM contribution_logs cl JOIN quests q ON q.id = cl.quest_id
  WHERE cl.id = p_contribution_id
  FOR UPDATE OF cl;
  IF NOT FOUND THEN RAISE EXCEPTION 'Quest contribution not found' USING ERRCODE = '22023'; END IF;
  IF c.user_id = v_caller OR NOT public.is_quest_member(c.quest_id, v_caller) THEN
    RAISE EXCEPTION 'Only other members of the quest review a contribution' USING ERRCODE = '42501';
  END IF;
  SELECT vote INTO v_vote FROM contribution_review_votes
  WHERE contribution_id = p_contribution_id AND reviewer_user_id = v_caller;
  IF v_vote IS NULL THEN RAISE EXCEPTION 'Vote first' USING ERRCODE = '22023'; END IF;

  v_quorum := greatest(1, CASE WHEN (c.features_config->'ocu'->>'review_quorum') ~ '^[0-9]{1,3}$'
                               THEN (c.features_config->'ocu'->>'review_quorum')::integer ELSE 1 END);
  SELECT count(*) INTO v_approvals FROM contribution_review_votes v
  WHERE v.contribution_id = p_contribution_id AND v.vote = 'approve' AND v.reviewer_user_id <> c.user_id
    AND public.is_quest_member(c.quest_id, v.reviewer_user_id);

  v_status := c.status;
  IF v_vote = 'dispute' AND c.status IN ('logged', 'pending') THEN
    v_status := 'disputed';
    UPDATE contribution_logs SET status = 'disputed', review_votes_count = v_approvals WHERE id = p_contribution_id;
  ELSIF v_vote = 'approve' AND v_approvals >= v_quorum AND c.status IN ('logged', 'pending', 'disputed') THEN
    v_status := 'verified';
    UPDATE contribution_logs SET status = 'verified', verified_by_user_id = v_caller, verified_at = now(),
                                 review_votes_count = v_approvals
    WHERE id = p_contribution_id;
  ELSE
    UPDATE contribution_logs SET review_votes_count = v_approvals WHERE id = p_contribution_id;
  END IF;
  RETURN jsonb_build_object('status', v_status, 'approvals', v_approvals, 'quorum', v_quorum);
END $$;

-- 2c. Déclarer une contribution en attente de relecture.
CREATE OR REPLACE FUNCTION public.submit_quest_contribution(p_row jsonb)
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  r public.contribution_logs;
  v_id uuid;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Sign in to log contributions' USING ERRCODE = '42501'; END IF;
  IF jsonb_typeof(p_row) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Invalid contribution' USING ERRCODE = '22023'; END IF;
  r := jsonb_populate_record(NULL::public.contribution_logs, p_row);
  IF r.quest_id IS NULL OR nullif(btrim(coalesce(r.title, '')), '') IS NULL THEN
    RAISE EXCEPTION 'A quest and a title are required' USING ERRCODE = '22023';
  END IF;
  IF NOT public.quest_accepts_writes(r.quest_id, v_caller) THEN
    RAISE EXCEPTION 'This quest does not accept your contributions' USING ERRCODE = '42501';
  END IF;
  INSERT INTO contribution_logs (user_id, quest_id, guild_id, territory_id, subtask_id, contribution_type, title,
                                 description, deliverable_url, role, ip_licence, task_type, fmv_input, half_days,
                                 difficulty, weight_factor, hours_logged, base_units, weighted_units, status)
  VALUES (v_caller, r.quest_id, r.guild_id, r.territory_id, r.subtask_id, r.contribution_type, left(btrim(r.title), 200),
          r.description, r.deliverable_url, r.role, coalesce(r.ip_licence, 'CC-BY-SA'), r.task_type, r.fmv_input,
          r.half_days, coalesce(r.difficulty, 'standard'), r.weight_factor, r.hours_logged, r.base_units,
          r.weighted_units, 'pending')
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;

REVOKE ALL ON FUNCTION public.verify_contribution(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.apply_contribution_review(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.submit_quest_contribution(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verify_contribution(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.apply_contribution_review(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_quest_contribution(jsonb) TO authenticated;

NOTIFY pgrst, 'reload schema';
