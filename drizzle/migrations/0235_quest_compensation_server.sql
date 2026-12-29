-- Compensations d'une quête (module OCU) : inscrites par la base, plus par le navigateur.
--
-- Constaté le 2026-12-29 : l'écran « Distribuer » (onglet Travail, responsables de la quête) inscrivait chaque
-- compensation avec contribution_id = l'identifiant de la quête, alors que la colonne référence contribution_logs :
-- l'insertion échouait (erreur ignorée), puis l'écran augmentait quand même coins_compensated de chaque contribution
-- depuis le navigateur. Les contributions paraissaient compensées sans aucune compensation inscrite. Par ailleurs la
-- règle « Users can insert compensations » laissait tout compte connecté inscrire une compensation sur n'importe quelle
-- quête, au nom de n'importe qui, pourvu qu'il signe compensated_by.
--
-- Une compensation n'est qu'une inscription : aucun solde ne bouge (les responsables notent ce qu'ils ont versé, en
-- Coins ou en euros hors de l'application). record_quest_compensation fait désormais tout en une transaction :
--   - l'appelant administre la quête (is_quest_admin : créateur, lead, coordination) ou est superadmin ;
--   - chaque montant va à une personne qui a des contributions vérifiées dans la quête et ne dépasse pas ce qui lui
--     reste à compenser (somme des fmv_value moins coins_compensated) ; sinon tout est refusé ;
--   - le montant est réparti sur ses contributions de la plus ancienne à la plus récente : une ligne de
--     contribution_compensations par contribution touchée (contribution_id correct) et coins_compensated /
--     compensation_status mis à jour en même temps ;
--   - une même demande (p_request_id) n'est inscrite qu'une fois (double clic, réseau) ;
--   - le journal de l'appelant reçoit la distribution (ocu_distribution), avec les montants inscrits.
-- Les règles d'écriture directe sur contribution_compensations sont retirées (la lecture ne change pas).
--
-- Nouvelle table quest_compensation_requests (sans clé étrangère vers une table existante, pour ne rien verrouiller) ;
-- aucune colonne ni déclencheur ajouté à une table existante. Seules les deux règles d'écriture de
-- contribution_compensations sont retirées (petite table, lock_timeout 5 s).
-- Retour en arrière : supabase/rollbacks/20270119670000_quest_compensation_server.sql.

SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS public.quest_compensation_requests (
  request_id uuid PRIMARY KEY,
  quest_id uuid NOT NULL,
  caller_id uuid NOT NULL,
  result jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.quest_compensation_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.quest_compensation_requests FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS "Users can insert compensations" ON public.contribution_compensations;
DROP POLICY IF EXISTS "Users can update their own compensations" ON public.contribution_compensations;

CREATE OR REPLACE FUNCTION public.record_quest_compensation(
  p_quest_id uuid,
  p_entries jsonb,
  p_mode text DEFAULT 'coins',
  p_currency text DEFAULT 'EUR',
  p_note text DEFAULT NULL,
  p_request_id uuid DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_request uuid := coalesce(p_request_id, gen_random_uuid());
  v_prev jsonb;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_currency text := upper(coalesce(nullif(btrim(p_currency), ''), 'EUR'));
  v_entry jsonb;
  v_user uuid;
  v_amount numeric;
  v_left numeric;
  v_apply numeric;
  v_remaining numeric;
  v_log record;
  v_comp_id uuid;
  v_rows jsonb := '[]'::jsonb;
  v_ids jsonb := '[]'::jsonb;
  v_users uuid[] := '{}';
  v_total numeric := 0;
  v_result jsonb;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Sign in to record compensations' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM quests WHERE id = p_quest_id) THEN
    RAISE EXCEPTION 'Quest not found' USING ERRCODE = '22023';
  END IF;
  IF NOT (public.is_quest_admin(p_quest_id, v_caller) OR public.is_platform_superadmin(v_caller)) THEN
    RAISE EXCEPTION 'Only the quest''s leads record compensations' USING ERRCODE = '42501';
  END IF;
  IF p_mode NOT IN ('coins', 'fiat', 'mixed') THEN RAISE EXCEPTION 'Invalid compensation mode' USING ERRCODE = '22023'; END IF;
  IF v_currency !~ '^[A-Z]{3}$' THEN RAISE EXCEPTION 'Invalid currency' USING ERRCODE = '22023'; END IF;
  IF length(coalesce(v_note, '')) > 1000 THEN RAISE EXCEPTION 'Note too long' USING ERRCODE = '22023'; END IF;
  IF jsonb_typeof(p_entries) IS DISTINCT FROM 'array' OR jsonb_array_length(p_entries) NOT BETWEEN 1 AND 200 THEN
    RAISE EXCEPTION 'Between 1 and 200 compensations at a time' USING ERRCODE = '22023';
  END IF;

  -- Une même demande n'est inscrite qu'une fois.
  INSERT INTO quest_compensation_requests (request_id, quest_id, caller_id) VALUES (v_request, p_quest_id, v_caller)
  ON CONFLICT (request_id) DO NOTHING;
  IF NOT FOUND THEN
    SELECT result INTO v_prev FROM quest_compensation_requests
    WHERE request_id = v_request AND quest_id = p_quest_id AND caller_id = v_caller;
    IF v_prev IS NULL THEN RAISE EXCEPTION 'Request already used' USING ERRCODE = '22023'; END IF;
    RETURN v_prev || jsonb_build_object('already_done', true);
  END IF;

  FOR v_entry IN SELECT value FROM jsonb_array_elements(p_entries) LOOP
    BEGIN
      v_user := (v_entry->>'user_id')::uuid;
      v_amount := round((v_entry->>'amount')::numeric, 2);
    EXCEPTION WHEN others THEN
      RAISE EXCEPTION 'Invalid compensation entry' USING ERRCODE = '22023';
    END;
    IF v_user IS NULL OR v_amount IS NULL OR v_amount <= 0 THEN
      RAISE EXCEPTION 'Invalid compensation entry' USING ERRCODE = '22023';
    END IF;
    IF v_user = ANY (v_users) THEN RAISE EXCEPTION 'One compensation per person' USING ERRCODE = '22023'; END IF;
    v_users := v_users || v_user;

    -- Ce qui reste à compenser, contributions verrouillées le temps de la transaction.
    PERFORM 1 FROM contribution_logs cl
    WHERE cl.quest_id = p_quest_id AND cl.user_id = v_user AND cl.status::text = 'verified' FOR UPDATE;
    SELECT coalesce(sum(greatest(coalesce(cl.fmv_value, 0) - coalesce(cl.coins_compensated, 0), 0)), 0) INTO v_remaining
    FROM contribution_logs cl
    WHERE cl.quest_id = p_quest_id AND cl.user_id = v_user AND cl.status::text = 'verified';
    IF v_amount > v_remaining + 0.005 THEN
      RAISE EXCEPTION 'Amount exceeds what remains to compensate (%)', trim_scale(round(v_remaining, 2)) USING ERRCODE = '22023';
    END IF;

    v_left := v_amount;
    FOR v_log IN
      SELECT cl.id, coalesce(cl.fmv_value, 0) AS fmv, coalesce(cl.coins_compensated, 0) AS done
      FROM contribution_logs cl
      WHERE cl.quest_id = p_quest_id AND cl.user_id = v_user AND cl.status::text = 'verified'
        AND coalesce(cl.fmv_value, 0) > coalesce(cl.coins_compensated, 0)
      ORDER BY cl.created_at, cl.id
    LOOP
      EXIT WHEN v_left <= 0;
      v_apply := least(v_left, v_log.fmv - v_log.done);
      INSERT INTO contribution_compensations (contribution_id, quest_id, user_id, amount_coins, amount_fiat,
                                              compensation_mode, currency, note, compensated_by)
      VALUES (v_log.id, p_quest_id, v_user,
              CASE WHEN p_mode = 'fiat' THEN 0 ELSE v_apply END,
              CASE WHEN p_mode = 'coins' THEN NULL ELSE v_apply END,
              p_mode, v_currency, v_note, v_caller)
      RETURNING id INTO v_comp_id;
      UPDATE contribution_logs
      SET coins_compensated = v_log.done + v_apply,
          compensation_status = CASE WHEN v_log.done + v_apply >= v_log.fmv THEN 'compensated' ELSE 'partial' END
      WHERE id = v_log.id;
      v_ids := v_ids || to_jsonb(v_comp_id::text);
      v_left := v_left - v_apply;
    END LOOP;

    v_rows := v_rows || jsonb_build_object('user_id', v_user, 'amount', v_amount - greatest(v_left, 0));
    v_total := v_total + v_amount - greatest(v_left, 0);
  END LOOP;

  INSERT INTO activity_log (actor_user_id, action_type, target_type, target_id, target_name, metadata)
  SELECT v_caller, 'ocu_distribution', 'quest', q.id, q.title,
         jsonb_build_object('distributions', v_rows, 'compensation_ids', v_ids, 'mode', p_mode, 'currency', v_currency,
                            'request_id', v_request,
                            'contract_id', (SELECT c.id FROM quest_contracts c WHERE c.quest_id = q.id
                                            AND c.status IN ('active', 'amended') ORDER BY c.created_at DESC LIMIT 1))
  FROM quests q WHERE q.id = p_quest_id;

  v_result := jsonb_build_object('recorded', jsonb_array_length(v_ids), 'people', cardinality(v_users),
                                 'total', trim_scale(v_total), 'already_done', false);
  UPDATE quest_compensation_requests SET result = v_result WHERE request_id = v_request;
  RETURN v_result;
END $$;

REVOKE ALL ON FUNCTION public.record_quest_compensation(uuid, jsonb, text, text, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_quest_compensation(uuid, jsonb, text, text, text, uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
