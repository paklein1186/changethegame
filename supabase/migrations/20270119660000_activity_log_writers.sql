-- Journal d'activité : la base écrit ce que les écrans ne peuvent plus écrire.
--
-- Depuis le 23/02 (20260223095140), seuls les admins écrivent dans activity_log : « All activity logging is handled
-- by SECURITY DEFINER triggers ». Quatre écrans écrivaient pourtant encore directement depuis le navigateur ; ces
-- lignes étaient refusées pour tous les autres comptes (constaté par Lovable le 2026-12-29), sans message :
--   1. une sous-tâche cochée ;
--   2. le financement d'une quête en crédits (quest_funded, l'une des interactions du Fil) ;
--   3. la sortie d'un contributeur (ocu_exit) ;
--   4. une distribution de compensations (ocu_distribution).
--
-- Comme pour les notifications, l'écran ne transmet plus que l'identifiant de ce qu'il vient d'écrire ; la base relit
-- la ligne, vérifie l'appelant et n'inscrit que ce qui a été enregistré, une seule fois, au nom de l'appelant :
--   1. log_subtask_completed (le déclencheur existant, AFTER UPDATE sur quest_subtasks) comparait le statut à 'done'
--      alors que les écrans et close_quest écrivent 'DONE' : il ne s'est jamais déclenché. Seule la fonction est
--      reprise (pas le déclencheur, donc aucun verrou sur la table). L'écran n'écrit plus « ctg_earned_subtask » au
--      nom du porteur avec le montant prévu par la tâche : les $CTG réellement émis sont dans le portefeuille.
--   2. log_quest_funded(funding) : le financement payé de l'appelant et sa dépense de crédits (la preuve de
--      notify_quest_funded), sans montant dans metadata, que tout compte connecté lit pour les interactions du Fil.
--   3. log_contributor_exit(exit) : la sortie enregistrée, par la personne qui sort ou un responsable de la quête (la
--      preuve de notify_contributor_exit), avec le règlement lu dans la sortie.
--   4. log_compensation_distribution(quest) : les compensations que l'appelant vient d'inscrire (contribution_compensations,
--      15 minutes), avec les montants inscrits, jamais ceux de l'écran ; rien si aucune ligne n'a été enregistrée.
--
-- Aucune table, colonne, règle ni déclencheur touché ; uniquement des fonctions.
-- Retour en arrière : supabase/rollbacks/20270119660000_activity_log_writers.sql.

SET LOCAL lock_timeout = '5s';

-- 1. Sous-tâche terminée (même fonction, statut comparé sans casse et transition depuis un autre statut ou NULL).
CREATE OR REPLACE FUNCTION public.log_subtask_completed()
  RETURNS trigger
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
BEGIN
  IF upper(NEW.status::text) = 'DONE' AND upper(coalesce(OLD.status::text, '')) <> 'DONE' THEN
    INSERT INTO public.activity_log (actor_user_id, action_type, target_type, target_id, target_name, metadata)
    VALUES (
      COALESCE(auth.uid(), NEW.assignee_user_id),
      'subtask_completed',
      'subtask',
      NEW.id,
      NEW.title,
      jsonb_build_object('quest_id', NEW.quest_id)
    );
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.log_subtask_completed() FROM PUBLIC, anon, authenticated;

-- 2. Financement d'une quête en crédits.
CREATE OR REPLACE FUNCTION public.log_quest_funded(p_funding_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  f record;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Sign in to log activity' USING ERRCODE = '42501'; END IF;
  SELECT * INTO f FROM quest_funding WHERE id = p_funding_id AND funder_user_id = v_caller
    AND upper(type) = 'CREDITS' AND upper(status) = 'PAID' AND refunded_at IS NULL
    AND created_at > now() - interval '15 minutes';
  IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM credit_transactions WHERE user_id = v_caller AND source = 'QUEST_FUNDING'
       AND related_entity_id = f.quest_id::text AND amount = -f.amount AND created_at > now() - interval '15 minutes') THEN
    RAISE EXCEPTION 'No paid funding to log' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM activity_log WHERE actor_user_id = v_caller AND action_type = 'quest_funded'
             AND created_at > now() - interval '1 day' AND metadata->>'funding_id' = f.id::text) THEN
    RETURN jsonb_build_object('logged', 0);
  END IF;
  INSERT INTO activity_log (actor_user_id, action_type, target_type, target_id, target_name, metadata)
  SELECT v_caller, 'quest_funded', 'quest', f.quest_id, q.title, jsonb_build_object('funding_id', f.id)
  FROM quests q WHERE q.id = f.quest_id;
  RETURN jsonb_build_object('logged', 1);
END $$;

-- 3. Sortie d'un contributeur.
CREATE OR REPLACE FUNCTION public.log_contributor_exit(p_exit_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  e record;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Sign in to log activity' USING ERRCODE = '42501'; END IF;
  SELECT * INTO e FROM contributor_exits WHERE id = p_exit_id AND coalesce(exit_initiated_by, user_id) = v_caller;
  IF NOT FOUND OR (e.user_id <> v_caller AND NOT coalesce(public.notification_entity_admin('QUEST', e.quest_id, v_caller), false)) THEN
    RAISE EXCEPTION 'Not allowed to log this exit' USING ERRCODE = '42501';
  END IF;
  IF e.exited_at < now() - interval '15 minutes' THEN
    RAISE EXCEPTION 'Exit too old to log' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM activity_log WHERE actor_user_id = v_caller AND action_type = 'ocu_exit'
             AND created_at > now() - interval '1 day' AND metadata->>'exit_id' = e.id::text) THEN
    RETURN jsonb_build_object('logged', 0);
  END IF;
  INSERT INTO activity_log (actor_user_id, action_type, target_type, target_id, target_name, metadata)
  SELECT v_caller, 'ocu_exit', 'quest', e.quest_id, q.title,
         jsonb_build_object('exit_id', e.id, 'user_id', e.user_id, 'exit_type', e.exit_type, 'leaver_class', e.leaver_class,
                            'settlement_status', e.settlement_status, 'settlement_amount', e.settlement_amount)
  FROM quests q WHERE q.id = e.quest_id;
  RETURN jsonb_build_object('logged', 1);
END $$;

-- 4. Distribution de compensations : ce que l'appelant vient d'inscrire et qui n'est pas encore au journal.
CREATE OR REPLACE FUNCTION public.log_compensation_distribution(p_quest_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_rows jsonb;
  v_ids jsonb;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Sign in to log activity' USING ERRCODE = '42501'; END IF;
  SELECT jsonb_agg(jsonb_build_object('user_id', cc.user_id, 'amount_coins', cc.amount_coins, 'amount_fiat', cc.amount_fiat,
                                      'currency', cc.currency, 'mode', cc.compensation_mode) ORDER BY cc.compensated_at),
         jsonb_agg(to_jsonb(cc.id::text))
    INTO v_rows, v_ids
  FROM contribution_compensations cc
  WHERE cc.quest_id = p_quest_id AND cc.compensated_by = v_caller AND cc.compensated_at > now() - interval '15 minutes'
    AND NOT EXISTS (SELECT 1 FROM activity_log a WHERE a.actor_user_id = v_caller AND a.action_type = 'ocu_distribution'
                    AND a.created_at > now() - interval '1 day' AND a.metadata->'compensation_ids' ? cc.id::text);
  IF v_rows IS NULL THEN RETURN jsonb_build_object('logged', 0); END IF;
  INSERT INTO activity_log (actor_user_id, action_type, target_type, target_id, target_name, metadata)
  SELECT v_caller, 'ocu_distribution', 'quest', q.id, q.title,
         jsonb_build_object('distributions', v_rows, 'compensation_ids', v_ids,
                            'contract_id', (SELECT c.id FROM quest_contracts c WHERE c.quest_id = q.id
                                            AND c.status IN ('active', 'amended') ORDER BY c.created_at DESC LIMIT 1))
  FROM quests q WHERE q.id = p_quest_id;
  RETURN jsonb_build_object('logged', 1);
END $$;

REVOKE ALL ON FUNCTION public.log_quest_funded(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.log_contributor_exit(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.log_compensation_distribution(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.log_quest_funded(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.log_contributor_exit(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.log_compensation_distribution(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
