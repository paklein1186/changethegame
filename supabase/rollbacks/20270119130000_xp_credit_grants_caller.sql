-- Annule 20270119130000_xp_credit_grants_caller.sql. À n'appliquer qu'avec le code d'avant (les écrans appelaient
-- grant_user_xp / grant_user_credits directement) : ce retour arrière ROUVRE les failles de l'audit du 2026-12-15
-- (visiteur qui crédite n'importe qui, compte qui se crédite ou donne de l'XP, renouvellement de confiance en boucle).
-- Le registre xp_reward_claims et le barème sont supprimés avec leur contenu.

DROP TRIGGER IF EXISTS trg_guard_trust_edge_bookkeeping ON public.trust_edges;
DROP FUNCTION IF EXISTS public.guard_trust_edge_bookkeeping();
DROP FUNCTION IF EXISTS public.claim_xp_reward(text, uuid);
DROP FUNCTION IF EXISTS public.pay_xp_reward(text, text, uuid, uuid, uuid, text, text, integer, text, text, uuid, text, boolean);
DROP TABLE IF EXISTS public.xp_reward_claims;
DROP TABLE IF EXISTS public.xp_reward_scale;

-- grant_user_xp : version du 2026-02-16 (20260216072325).
CREATE OR REPLACE FUNCTION public.grant_user_xp(
  _target_user_id uuid,
  _type text,
  _amount integer,
  _topic_id uuid DEFAULT NULL,
  _territory_id uuid DEFAULT NULL,
  _related_entity_type text DEFAULT NULL,
  _related_entity_id text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _actor_id uuid := auth.uid();
  _current_xp integer;
  _current_xp_recent integer;
  _new_level integer;
  _today_total integer;
  _new_xp integer;
BEGIN
  IF _actor_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF _amount <= 0 THEN
    RETURN;
  END IF;

  -- Daily cap check for COMMENT_UPVOTED
  IF _type = 'COMMENT_UPVOTED' THEN
    SELECT COALESCE(SUM(amount), 0) INTO _today_total
    FROM xp_events
    WHERE user_id = _target_user_id
      AND type = 'COMMENT_UPVOTED'
      AND created_at >= date_trunc('day', now());
    
    IF _today_total >= 50 THEN
      RETURN;
    END IF;
  END IF;

  -- Insert XP event
  INSERT INTO xp_events (user_id, type, amount, topic_id, territory_id, related_entity_type, related_entity_id)
  VALUES (_target_user_id, _type, _amount, _topic_id, _territory_id, _related_entity_type, _related_entity_id);

  -- Update profile totals
  SELECT COALESCE(xp, 0), COALESCE(xp_recent_12m, 0)
  INTO _current_xp, _current_xp_recent
  FROM profiles
  WHERE user_id = _target_user_id;

  _new_xp := _current_xp + _amount;

  -- 15-level Regenerative Collaboration Ladder thresholds
  _new_level := CASE
    WHEN _new_xp >= 12000 THEN 15
    WHEN _new_xp >= 9000 THEN 14
    WHEN _new_xp >= 6500 THEN 13
    WHEN _new_xp >= 4500 THEN 12
    WHEN _new_xp >= 3000 THEN 11
    WHEN _new_xp >= 2000 THEN 10
    WHEN _new_xp >= 1300 THEN 9
    WHEN _new_xp >= 900 THEN 8
    WHEN _new_xp >= 600 THEN 7
    WHEN _new_xp >= 400 THEN 6
    WHEN _new_xp >= 250 THEN 5
    WHEN _new_xp >= 150 THEN 4
    WHEN _new_xp >= 75 THEN 3
    WHEN _new_xp >= 25 THEN 2
    ELSE 1
  END;

  UPDATE profiles
  SET xp = _new_xp,
      xp_recent_12m = _current_xp_recent + _amount,
      xp_level = _new_level,
      contribution_index = _new_xp / 10
  WHERE user_id = _target_user_id;

  -- Legacy xp_transactions
  INSERT INTO xp_transactions (user_id, type, amount_xp, description, related_entity_type, related_entity_id)
  VALUES (_target_user_id, 'REWARD', _amount, _type, _related_entity_type, _related_entity_id);
END;
$function$;

-- grant_user_credits : version du 2026-02-25 (20260225123606).
CREATE OR REPLACE FUNCTION public.grant_user_credits(_target_user_id uuid, _amount integer, _type text, _source text DEFAULT NULL::text, _related_entity_type text DEFAULT NULL::text, _related_entity_id text DEFAULT NULL::text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  _actor_id uuid := auth.uid();
  _current_balance integer;
  _is_admin boolean;
BEGIN
  IF _amount <= 0 THEN
    RAISE EXCEPTION 'Amount must be positive';
  END IF;

  IF _type NOT IN (
    'INITIAL_GRANT', 'PURCHASE', 'REFERRAL_BONUS', 'QUEST_REWARD',
    'ACHIEVEMENT_REWARD', 'MILESTONE_REWARD', 'ADMIN_GRANT',
    'QUEST_REWARD_EARNED', 'SUBSCRIPTION_MONTHLY_CREDIT',
    'TRUST_EDGE_CREATOR', 'TRUST_EDGE_USEFUL', 'TRUST_EDGE_RENEWAL',
    'TRUST_EDGE_MUTUAL', 'TRUST_EDGE_FACILITATOR', 'TRUST_EDGE_STEWARD_RECEIVED',
    'ECO_QUEST_REWARD'
  ) THEN
    RAISE EXCEPTION 'Invalid credit transaction type';
  END IF;

  _is_admin := (_actor_id IS NOT NULL AND public.has_role(_actor_id, 'admin'));

  IF _actor_id IS NOT NULL AND NOT _is_admin AND _target_user_id != _actor_id THEN
    IF _type IN ('QUEST_REWARD', 'QUEST_REWARD_EARNED', 'ECO_QUEST_REWARD')
       AND _related_entity_type = 'quest'
       AND _related_entity_id IS NOT NULL THEN
      IF NOT EXISTS (
        SELECT 1 FROM quests WHERE id = _related_entity_id::uuid AND created_by_user_id = _actor_id
      ) THEN
        -- Allow trigger-context calls
        IF pg_trigger_depth() = 0 THEN
          RAISE EXCEPTION 'Only quest creators or admins can grant quest rewards';
        END IF;
      END IF;
    ELSIF _type IN ('TRUST_EDGE_MUTUAL', 'TRUST_EDGE_STEWARD_RECEIVED')
          AND pg_trigger_depth() > 0 THEN
      NULL;
    ELSE
      IF pg_trigger_depth() = 0 THEN
        RAISE EXCEPTION 'Cannot grant credits to other users';
      END IF;
    END IF;
  END IF;

  SELECT COALESCE(credits_balance, 0) INTO _current_balance
  FROM profiles WHERE user_id = _target_user_id FOR UPDATE;

  INSERT INTO credit_transactions (user_id, type, amount, source, related_entity_type, related_entity_id)
  VALUES (_target_user_id, _type, _amount, _source, _related_entity_type, _related_entity_id);

  UPDATE profiles SET credits_balance = _current_balance + _amount WHERE user_id = _target_user_id;
END;
$$;

-- process_trust_renewal : version du 2026-12-11 (20270114160000).
CREATE OR REPLACE FUNCTION public.process_trust_renewal(p_edge_id uuid, p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _edge RECORD;
  _target_name TEXT;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' AND (auth.uid() IS NULL OR p_user_id IS DISTINCT FROM auth.uid()) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  -- Verify the edge belongs to the user
  SELECT * INTO _edge FROM trust_edges WHERE id = p_edge_id AND created_by = p_user_id AND status = 'active';
  IF _edge IS NULL THEN
    RETURN jsonb_build_object('error', 'Edge not found or not owned by you');
  END IF;

  -- Update last_confirmed_at
  UPDATE trust_edges
  SET last_confirmed_at = now(),
      updated_at = now(),
      renewal_notified_at = NULL,
      renewal_credit_granted = true
  WHERE id = p_edge_id;

  -- Grant +2 credits for renewal
  IF NOT _edge.renewal_credit_granted THEN
    INSERT INTO credit_transactions (user_id, amount, type, source, related_entity_type, related_entity_id)
    VALUES (p_user_id, 2, 'TRUST_RENEWAL', 'Trust attestation renewed', 'trust_edge', p_edge_id::text);

    -- Update user balance
    UPDATE profiles SET credits_balance = credits_balance + 2 WHERE user_id = p_user_id;
  END IF;

  -- Resolve target name for response
  IF _edge.to_node_type = 'profile' THEN
    SELECT name INTO _target_name FROM profiles WHERE user_id = _edge.to_node_id::uuid;
  ELSIF _edge.to_node_type = 'guild' THEN
    SELECT name INTO _target_name FROM guilds WHERE id = _edge.to_node_id::uuid;
  ELSIF _edge.to_node_type = 'quest' THEN
    SELECT title INTO _target_name FROM quests WHERE id = _edge.to_node_id::uuid;
  ELSIF _edge.to_node_type = 'service' THEN
    SELECT title INTO _target_name FROM services WHERE id = _edge.to_node_id::uuid;
  ELSIF _edge.to_node_type = 'partner_entity' THEN
    SELECT name INTO _target_name FROM companies WHERE id = _edge.to_node_id::uuid;
  END IF;

  RETURN jsonb_build_object('success', true, 'target_name', COALESCE(_target_name, 'Unknown'));
END;
$function$;

-- Droits d'avant : exécutables par tous (aucune révocation n'existait).
GRANT EXECUTE ON FUNCTION public.grant_user_xp(uuid, text, integer, uuid, uuid, text, text) TO PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.grant_user_credits(uuid, integer, text, text, text, text) TO PUBLIC, anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
