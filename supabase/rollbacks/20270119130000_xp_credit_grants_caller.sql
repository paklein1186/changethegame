-- Annule 20270119130000_xp_credit_grants_caller.sql. À n'appliquer qu'avec le code d'avant (les écrans appelaient
-- grant_user_xp / grant_user_credits directement) : ce retour arrière ROUVRE les failles de l'audit du 2026-12-15
-- (visiteur qui crédite n'importe qui, compte qui se crédite ou donne de l'XP, renouvellement de confiance en boucle).
-- Le registre xp_reward_claims et le barème sont supprimés avec leur contenu.
-- Il rouvre aussi le séquestre en crédits des quêtes à l'écriture directe par leurs responsables, la mise en séquestre
-- du budget sans débit quand la personne qui a créé la quête publie, et l'acceptation de sa propre proposition, payée
-- sans séquestre. Les crédits déjà débités des séquestres n'y retournent pas.

DROP TRIGGER IF EXISTS trg_guard_trust_edge_bookkeeping ON public.trust_edges;
DROP FUNCTION IF EXISTS public.guard_trust_edge_bookkeeping();
DROP FUNCTION IF EXISTS public.claim_xp_reward(text, uuid);
DROP FUNCTION IF EXISTS public.pay_xp_reward(text, text, uuid, uuid, uuid, text, text, integer, text, text, uuid, text, boolean);
DROP FUNCTION IF EXISTS public.pay_xp_reward(text, text, uuid, uuid, uuid, text, text, integer, text, text, uuid, text, boolean, uuid);
DROP TRIGGER IF EXISTS trg_guard_quest_escrow_credits ON public.quests;
DROP FUNCTION IF EXISTS public.guard_quest_escrow_credits();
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

-- validate_quest_credit_budget : version du 2026-02-25 (20260225222715).
CREATE OR REPLACE FUNCTION public.validate_quest_credit_budget()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _creator_balance integer;
BEGIN
  -- Only check when a quest is published (draft -> non-draft transition)
  IF COALESCE(OLD.is_draft, true) = true AND COALESCE(NEW.is_draft, false) = false THEN
    -- Only enforce for credit-funded quests with a budget > 0
    IF NEW.funding_type = 'CREDITS' AND COALESCE(NEW.credit_budget, 0) > 0 THEN
      SELECT COALESCE(credits_balance, 0)
      INTO _creator_balance
      FROM profiles
      WHERE user_id = NEW.created_by_user_id;

      IF _creator_balance < COALESCE(NEW.credit_budget, 0) THEN
        RAISE EXCEPTION 'Insufficient credits to fund this quest. You have % credits but need %.', _creator_balance, NEW.credit_budget;
      END IF;

      -- Escrow the credits
      UPDATE profiles
      SET credits_balance = credits_balance - NEW.credit_budget
      WHERE user_id = NEW.created_by_user_id;

      INSERT INTO credit_transactions (user_id, type, amount, source, related_entity_type, related_entity_id)
      VALUES (NEW.created_by_user_id, 'QUEST_BUDGET_SPENT', -NEW.credit_budget, 'Quest budget escrowed', 'quest', NEW.id::text);

      NEW.escrow_credits := COALESCE(NEW.escrow_credits, 0) + NEW.credit_budget;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

-- protect_profile_sensitive_fields : version du 2026-12-14 (20270118160000).
CREATE OR REPLACE FUNCTION public.protect_profile_sensitive_fields()
  RETURNS trigger
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND auth.uid() = NEW.user_id THEN
    NEW.credits_balance := OLD.credits_balance;
    NEW.xp := OLD.xp;
    NEW.xp_level := OLD.xp_level;
    NEW.xp_recent_12m := OLD.xp_recent_12m;
    NEW.contribution_index := OLD.contribution_index;
    IF coalesce(current_setting('ctg.governance_weight_sync', true), '') <> 'on' THEN
      NEW.total_shares_a := OLD.total_shares_a;
      NEW.total_shares_b := OLD.total_shares_b;
      NEW.governance_weight := OLD.governance_weight;
      NEW.is_cooperative_member := OLD.is_cooperative_member;
    END IF;
    NEW.lifetime_credits_earned := OLD.lifetime_credits_earned;
    NEW.lifetime_credits_spent := OLD.lifetime_credits_spent;
    NEW.lifetime_credits_faded := OLD.lifetime_credits_faded;
    NEW.demurrage_exempt := OLD.demurrage_exempt;
    NEW.last_demurrage_at := OLD.last_demurrage_at;
    -- Trust XP fields
    NEW.stewardship_xp := OLD.stewardship_xp;
    NEW.maker_xp := OLD.maker_xp;
    NEW.resource_catalyst_xp := OLD.resource_catalyst_xp;
    NEW.community_xp := OLD.community_xp;
    NEW.tech_commons_xp := OLD.tech_commons_xp;
    NEW.xp_pending := OLD.xp_pending;
    NEW.trust_xp_granted_this_month := OLD.trust_xp_granted_this_month;
    NEW.trust_xp_month_key := OLD.trust_xp_month_key;
  END IF;
  RETURN NEW;
END;
$$;

-- decide_quest_proposal : version du 2026-11-28 (20261128160000), droits compris.
CREATE OR REPLACE FUNCTION public.decide_quest_proposal(p_proposal_id uuid, p_decision text, p_actor uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_server boolean := auth.uid() IS NULL AND coalesce(auth.role(), '') = 'service_role';
  v_actor uuid;
  p record;
  q record;
  v_guild uuid;
  v_credits integer := 0;
  v_euros numeric := 0;
  v_claims text;
BEGIN
  IF p_decision NOT IN ('accept', 'reject') THEN RAISE EXCEPTION 'Invalid decision' USING ERRCODE = '22023'; END IF;
  IF v_uid IS NULL AND NOT v_server THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501'; END IF;

  SELECT * INTO p FROM quest_proposals WHERE id = p_proposal_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Proposal not found' USING ERRCODE = 'P0002'; END IF;
  SELECT id, title, created_by_user_id, guild_id INTO q FROM quests WHERE id = p.quest_id;
  v_guild := coalesce(q.guild_id, (SELECT h.entity_id FROM quest_hosts h
                                   WHERE h.quest_id = q.id AND upper(h.entity_type::text) = 'GUILD' LIMIT 1));

  IF v_server THEN
    v_actor := p_actor;
  ELSE
    v_actor := v_uid;
    IF NOT (q.created_by_user_id = v_uid OR public.has_role(v_uid, 'admin')
            OR EXISTS (SELECT 1 FROM guild_members gm WHERE gm.guild_id = v_guild AND gm.user_id = v_uid
                       AND upper(gm.role::text) = 'ADMIN')) THEN
      RAISE EXCEPTION 'Only the quest owner or a guild admin can decide' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF p.status <> 'PENDING' THEN RAISE EXCEPTION 'Proposal already decided' USING ERRCODE = 'P0001'; END IF;

  UPDATE quest_proposals SET status = CASE WHEN p_decision = 'accept' THEN 'ACCEPTED' ELSE 'REJECTED' END, updated_at = now()
  WHERE id = p.id;

  IF p.proposer_type = 'USER' AND p.proposer_id ~* '^[0-9a-f-]{36}$' THEN
    IF p_decision = 'accept' THEN
      v_credits := greatest(coalesce(p.requested_credits, 0), 0);
      v_euros := greatest(coalesce(p.requested_fiat, 0), 0);
      IF v_credits > 0 THEN
        INSERT INTO credit_transactions (user_id, type, amount, source, related_entity_type, related_entity_id)
        VALUES (p.proposer_id::uuid, 'QUEST_REWARD', v_credits, 'QUEST_PROPOSAL_ACCEPTED', 'quest', q.id::text);
        UPDATE profiles SET credits_balance = coalesce(credits_balance, 0) + v_credits WHERE user_id = p.proposer_id::uuid;
      END IF;
      -- XP de la personne aidante (20, PROPOSAL_ACCEPTED), comme l'écran. grant_user_xp exige une personne connectée :
      -- pour un appel du serveur, on agit au nom de p_actor le temps de l'appel.
      IF v_actor IS NOT NULL THEN
        IF v_server THEN
          v_claims := current_setting('request.jwt.claims', true);
          PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_actor, 'role', 'authenticated')::text, true);
        END IF;
        BEGIN
          PERFORM public.grant_user_xp(p.proposer_id::uuid, 'PROPOSAL_ACCEPTED', 20, NULL, NULL, 'Quest', q.id::text);
        EXCEPTION WHEN OTHERS THEN
          RAISE WARNING 'decide_quest_proposal: XP non attribuée (%)', SQLERRM;
        END;
        IF v_server THEN PERFORM set_config('request.jwt.claims', coalesce(v_claims, ''), true); END IF;
      END IF;
    END IF;
    INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id, deep_link_url)
    VALUES (p.proposer_id::uuid,
            CASE WHEN p_decision = 'accept' THEN 'QUEST_PROPOSAL_ACCEPTED' ELSE 'QUEST_PROPOSAL_REJECTED' END,
            CASE WHEN p_decision = 'accept' THEN 'Proposition acceptée' ELSE 'Proposition non retenue' END,
            '« ' || p.title || ' » (' || q.title || ') '
              || CASE WHEN p_decision = 'accept' THEN 'a été acceptée.' ELSE 'n''a pas été retenue cette fois-ci.' END
              || CASE WHEN v_credits > 0 THEN ' ' || v_credits || ' crédits vous ont été versés.' ELSE '' END
              || CASE WHEN v_euros > 0 THEN ' Les ' || v_euros || ' € demandés se règlent directement avec l''équipe.' ELSE '' END,
            'QUEST', q.id, '/quests/' || q.id::text);
  END IF;

  RETURN jsonb_build_object('proposal_id', p.id, 'status', CASE WHEN p_decision = 'accept' THEN 'ACCEPTED' ELSE 'REJECTED' END,
                            'credits_granted', v_credits, 'fiat_to_follow', v_euros);
END;
$$;
REVOKE ALL ON FUNCTION public.decide_quest_proposal(uuid, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decide_quest_proposal(uuid, text, uuid) TO authenticated, service_role;

-- Droits d'avant : exécutables par tous (aucune révocation n'existait).
GRANT EXECUTE ON FUNCTION public.grant_user_xp(uuid, text, integer, uuid, uuid, text, text) TO PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.grant_user_credits(uuid, integer, text, text, text, text) TO PUBLIC, anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
