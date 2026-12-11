-- Fonctions monétaires : l'appelant décide, plus le paramètre (audit du 14/11, S1).
--
-- Vérifié en production le 2026-12-11 avec la clé publique : transfer_ctg et exchange_ctg_to_credits
-- s'exécutaient pour un visiteur sans compte (refus seulement sur le montant 0). Elles prennent
-- l'expéditeur en paramètre : n'importe qui pouvait vider le portefeuille $CTG de n'importe qui.
-- admin_grant_ctg / admin_deduct_ctg et set_ctg_exchange_rate croyaient le paramètre p_admin_id :
-- l'identifiant d'un admin (public sur son profil) suffisait pour frapper des $CTG ou changer le taux.
-- apply_monthly_demurrage, sans garde mensuelle ni plafond, pouvait être relancée avec un taux de 100 %.
--
-- 1. Réservées au serveur (clé de service) : transfert, échange, fonte, recherche d'un compte par
--    e-mail, libération d'XP, facturation d'agent, récompenses éco. Leurs appelants sont des fonctions
--    serveur qui vérifient déjà la personne (ctg-transfer, ctg-exchange, guild-mcp, invite-quest-email,
--    apply-*-demurrage, release-pending-xp) ou un déclencheur.
-- 2. Gardées pour les comptes connectés, mais la base lit l'appelant : dotation et retrait admin,
--    taux d'échange (admin), paiement d'agent et renouvellement de confiance (soi-même seulement).
-- 3. La fonte mensuelle ne passe qu'une fois par mois, taux entre 0 et 5 %.

-- 1. Serveur seulement (toutes les surcharges, quelle que soit leur signature en production).
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
           WHERE n.nspname = 'public' AND p.proname IN (
             'transfer_ctg', 'exchange_ctg_to_credits', 'apply_ctg_demurrage', 'apply_monthly_demurrage',
             'get_user_id_by_email', 'release_pending_trust_xp', 'check_agent_billing', 'distribute_eco_quest_rewards')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
  END LOOP;
END $$;


-- 2. L'appelant, lu par la base.

CREATE OR REPLACE FUNCTION public.admin_grant_ctg(
  p_admin_id UUID, p_user_id UUID, p_amount NUMERIC, p_note TEXT DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_balance NUMERIC;
BEGIN
  IF auth.uid() IS NULL OR p_admin_id IS DISTINCT FROM auth.uid()
     OR NOT EXISTS (SELECT 1 FROM user_roles WHERE user_id = auth.uid() AND role IN ('admin', 'superadmin')) THEN
    RAISE EXCEPTION 'Unauthorized: admin role required';
  END IF;
  IF p_amount <= 0 THEN RAISE EXCEPTION 'Amount must be positive'; END IF;

  INSERT INTO ctg_wallets (user_id, balance, lifetime_earned, updated_at)
  VALUES (p_user_id, p_amount, p_amount, now())
  ON CONFLICT (user_id) DO UPDATE SET
    balance = ctg_wallets.balance + p_amount,
    lifetime_earned = ctg_wallets.lifetime_earned + p_amount,
    updated_at = now();

  SELECT balance INTO v_balance FROM ctg_wallets WHERE user_id = p_user_id;

  INSERT INTO ctg_transactions (user_id, amount, type, note, balance_after)
  VALUES (p_user_id, p_amount, 'ADMIN_GRANT', COALESCE(p_note, 'Admin grant by ' || p_admin_id::text), v_balance);

  UPDATE profiles SET ctg_balance = v_balance WHERE user_id = p_user_id;

  RETURN jsonb_build_object('new_balance', v_balance, 'granted', p_amount);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_deduct_ctg(
  p_admin_id UUID, p_user_id UUID, p_amount NUMERIC, p_note TEXT DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_balance NUMERIC;
  v_deduct NUMERIC;
BEGIN
  IF auth.uid() IS NULL OR p_admin_id IS DISTINCT FROM auth.uid()
     OR NOT EXISTS (SELECT 1 FROM user_roles WHERE user_id = auth.uid() AND role IN ('admin', 'superadmin')) THEN
    RAISE EXCEPTION 'Unauthorized: admin role required';
  END IF;
  IF p_amount <= 0 THEN RAISE EXCEPTION 'Amount must be positive'; END IF;

  SELECT balance INTO v_balance FROM ctg_wallets WHERE user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'User wallet not found'; END IF;

  v_deduct := LEAST(p_amount, v_balance);

  UPDATE ctg_wallets SET balance = balance - v_deduct, lifetime_spent = lifetime_spent + v_deduct, updated_at = now()
  WHERE user_id = p_user_id;
  v_balance := v_balance - v_deduct;

  INSERT INTO ctg_transactions (user_id, amount, type, note, balance_after)
  VALUES (p_user_id, -v_deduct, 'ADMIN_DEDUCT', COALESCE(p_note, 'Admin deduct by ' || p_admin_id::text), v_balance);

  UPDATE profiles SET ctg_balance = v_balance WHERE user_id = p_user_id;

  RETURN jsonb_build_object('new_balance', v_balance, 'deducted', v_deduct);
END;
$$;

CREATE OR REPLACE FUNCTION public.set_ctg_exchange_rate(p_admin_id uuid, p_new_rate numeric, p_reason text DEFAULT NULL)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  result json;
BEGIN
  IF auth.uid() IS NULL OR p_admin_id IS DISTINCT FROM auth.uid()
     OR NOT EXISTS (SELECT 1 FROM user_roles WHERE user_id = auth.uid() AND role IN ('admin', 'superadmin')) THEN
    RAISE EXCEPTION 'Unauthorized: admin role required' USING ERRCODE = '42501';
  END IF;
  IF p_new_rate IS NULL OR p_new_rate < 1 OR p_new_rate > 1000 THEN
    RAISE EXCEPTION 'Rate must be between 1 and 1000';
  END IF;
  UPDATE public.ctg_exchange_rates SET active = false WHERE active = true;

  INSERT INTO public.ctg_exchange_rates (set_by_user_id, rate_ctg_to_credits, reason, active, valid_from)
  VALUES (p_admin_id, p_new_rate, p_reason, true, now())
  RETURNING json_build_object('id', id, 'rate', rate_ctg_to_credits, 'reason', reason) INTO result;

  RETURN result;
END;
$$;

CREATE OR REPLACE FUNCTION public.process_agent_payment(
  p_user_id uuid,
  p_amount numeric,
  p_agent_id uuid,
  p_type text -- 'hire' or 'usage'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_credits_balance numeric;
  v_coins_balance numeric;
  v_credits_used numeric := 0;
  v_coins_used numeric := 0;
  v_remaining numeric;
  v_creator_id uuid;
  v_creator_share numeric;
  v_platform_share numeric;
  v_platform_fee numeric := 0.20; -- 20% platform fee
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' AND (auth.uid() IS NULL OR p_user_id IS DISTINCT FROM auth.uid()) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  -- If amount is 0, just return success
  IF p_amount <= 0 THEN
    RETURN jsonb_build_object('success', true, 'coin_value', 0, 'credits_used', 0, 'coins_used', 0);
  END IF;

  -- Lock user row
  SELECT credits_balance, coins_balance INTO v_credits_balance, v_coins_balance
  FROM profiles
  WHERE user_id = p_user_id
  FOR UPDATE;

  -- Check total available
  IF (v_credits_balance + v_coins_balance) < p_amount THEN
    RETURN jsonb_build_object('success', false, 'error', 'Insufficient balance');
  END IF;

  -- Deduct: credits first, then coins
  v_remaining := p_amount;

  IF v_credits_balance > 0 THEN
    v_credits_used := LEAST(v_credits_balance, v_remaining);
    v_remaining := v_remaining - v_credits_used;
  END IF;

  IF v_remaining > 0 THEN
    v_coins_used := v_remaining;
  END IF;

  -- Update balances
  UPDATE profiles
  SET credits_balance = credits_balance - v_credits_used,
      coins_balance = coins_balance - v_coins_used
  WHERE user_id = p_user_id;

  -- Calculate revenue shares (everything normalized to coin value)
  v_creator_share := p_amount * (1.0 - v_platform_fee);
  v_platform_share := p_amount * v_platform_fee;

  -- Get creator
  SELECT creator_user_id INTO v_creator_id FROM agents WHERE id = p_agent_id;

  -- Pay creator in coins
  IF v_creator_id IS NOT NULL AND v_creator_share > 0 THEN
    UPDATE profiles
    SET coins_balance = coins_balance + v_creator_share
    WHERE user_id = v_creator_id;
  END IF;

  -- Record transaction
  INSERT INTO agent_transactions (user_id, agent_id, type, amount, coin_value, credits_used, coins_used, creator_share, platform_share)
  VALUES (p_user_id, p_agent_id, p_type, p_amount, p_amount, v_credits_used, v_coins_used, v_creator_share, v_platform_share);

  -- Record coin transaction for creator
  IF v_creator_id IS NOT NULL AND v_creator_share > 0 THEN
    INSERT INTO coin_transactions (user_id, amount, type, source, related_entity_id, related_entity_type)
    VALUES (v_creator_id, v_creator_share, 'earn', 'agent_' || p_type, p_agent_id, 'agent');
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'coin_value', p_amount,
    'credits_used', v_credits_used,
    'coins_used', v_coins_used,
    'creator_share', v_creator_share,
    'platform_share', v_platform_share
  );
END;
$$;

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

CREATE OR REPLACE FUNCTION public.apply_monthly_demurrage(
  _fade_rate NUMERIC DEFAULT 0.01
)
RETURNS TABLE(
  credits_users_faded INTEGER,
  credits_total_faded INTEGER,
  ctg_users_faded INTEGER,
  ctg_total_faded INTEGER,
  treasury_credited INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _user RECORD;
  _fade NUMERIC;
  _credits_users INT := 0;
  _credits_total INT := 0;
  _ctg_users INT := 0;
  _ctg_total INT := 0;
  _treasury_gain INT := 0;
BEGIN
  IF _fade_rate IS NULL OR _fade_rate <= 0 OR _fade_rate > 0.05 THEN
    RAISE EXCEPTION 'Fade rate must be between 0 and 0.05';
  END IF;
  -- Une seule fonte par mois, même si on la relance (deux appels simultanés attendent l'un l'autre).
  PERFORM pg_advisory_xact_lock(hashtext('apply_monthly_demurrage'));
  IF EXISTS (SELECT 1 FROM public.cooperative_settings WHERE key = 'monthly_demurrage_last_run'
             AND (value #>> '{}')::timestamptz >= date_trunc('month', now())) THEN
    RETURN QUERY SELECT 0, 0, 0, 0, 0;
    RETURN;
  END IF;
  INSERT INTO public.cooperative_settings (key, value, updated_at)
  VALUES ('monthly_demurrage_last_run', to_jsonb(now()), now())
  ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now();
  FOR _user IN
    SELECT user_id, credits_balance
    FROM public.profiles
    WHERE credits_balance > 0 AND demurrage_exempt = false
  LOOP
    _fade := GREATEST(1, FLOOR(_user.credits_balance * _fade_rate));
    UPDATE public.profiles
      SET credits_balance = credits_balance - _fade,
          lifetime_credits_faded = lifetime_credits_faded + _fade,
          updated_at = now()
      WHERE user_id = _user.user_id;
    INSERT INTO public.demurrage_log (user_id, balance_before, fade_amount, balance_after, fade_rate)
      VALUES (_user.user_id, _user.credits_balance, _fade, _user.credits_balance - _fade, _fade_rate);
    INSERT INTO public.credit_transactions (user_id, type, amount, source)
      VALUES (_user.user_id, 'DEMURRAGE_FADE', -_fade, 'Monthly ecosystem redistribution (1%)');
    _credits_users := _credits_users + 1;
    _credits_total := _credits_total + _fade::INT;
    _treasury_gain := _treasury_gain + _fade::INT;
  END LOOP;

  IF _treasury_gain > 0 THEN
    UPDATE public.cooperative_settings
      SET value = to_jsonb(COALESCE((value)::integer, 0) + _treasury_gain),
          updated_at = now()
      WHERE key = 'treasury_balance';
  END IF;

  FOR _user IN
    SELECT user_id, balance
    FROM public.ctg_wallets
    WHERE balance > 0
  LOOP
    _fade := GREATEST(1, FLOOR(_user.balance * _fade_rate));
    UPDATE public.ctg_wallets
      SET balance = balance - _fade,
          updated_at = now()
      WHERE user_id = _user.user_id;
    UPDATE public.profiles
      SET ctg_balance = ctg_balance - _fade
      WHERE user_id = _user.user_id;
    UPDATE public.ctg_commons_wallet
      SET balance = balance + _fade,
          lifetime_received = lifetime_received + _fade,
          updated_at = now();
    INSERT INTO public.ctg_transactions (
      user_id, amount, balance_after, type, note
    ) VALUES (
      _user.user_id,
      -_fade,
      (_user.balance - _fade),
      'DEMURRAGE_FADE',
      'Monthly 1% demurrage — returned to commons'
    );
    _ctg_users := _ctg_users + 1;
    _ctg_total := _ctg_total + _fade::INT;
  END LOOP;

  RETURN QUERY SELECT _credits_users, _credits_total, _ctg_users, _ctg_total, _treasury_gain;
END;
$$;

-- La dernière fonte connue sert de point de départ : si elle a déjà eu lieu ce mois-ci, la relance
-- de ce mois ne fait rien.
INSERT INTO public.cooperative_settings (key, value, updated_at)
SELECT 'monthly_demurrage_last_run', to_jsonb(max(created_at)), now() FROM public.demurrage_log HAVING max(created_at) IS NOT NULL
ON CONFLICT (key) DO NOTHING;

DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
           WHERE n.nspname = 'public' AND p.proname IN (
             'admin_grant_ctg', 'admin_deduct_ctg', 'set_ctg_exchange_rate', 'process_agent_payment', 'process_trust_renewal')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', r.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', r.sig);
  END LOOP;
END $$;

