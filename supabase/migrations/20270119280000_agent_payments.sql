-- Paiement des agents (2026-12-15) : un seul chemin, dans la base, avec la personne connectée.
--
-- Ce qui ne marchait pas :
-- 1. agent-chat et unit-agent-chat débitaient avec la clé serveur : spend_user_credits et spend_user_coins lisent
--    auth.uid(), vide sous cette clé, et refusaient. Tout usage payant d'un agent répondait « solde insuffisant ».
-- 2. Le navigateur appelait en plus process_agent_payment avant chaque message et pour engager un agent. Cette
--    fonction ne levait pas ctg.credits_debit : protect_profile_sensitive_fields remettait donc le solde en crédits du
--    payeur, mais elle versait 80 % du prix au créateur en Coins, retirables en euros. Chaque message à un agent payant
--    créait des Coins à partir de rien (un cas en base : le test de son propre agent par son créateur, 4 Coins).
-- 3. N'importe quel compte pouvait s'inscrire comme ayant engagé un agent sans payer (règle « Users can hire agents »).
-- 4. spend_user_coins cherchait le profil par profiles.id, qui n'est pas l'identifiant du compte : il refusait toujours.
-- 5. La colonne agents.deep_price (20260921150000) n'est pas en production : créer ou modifier un agent externe la
--    demandait.
--
-- Ce que fait cette migration :
-- • pay_agent(agent, sorte, rattachement, approfondi) : la base lit l'appelant, prend le prix et la monnaie sur la
--   fiche de l'agent (jamais du navigateur), débite le payeur sous condition et l'inscrit à son journal, puis verse
--   chaque part dans la monnaie payée : crédits pour crédits, Coins pour Coins (jamais de crédits changés en Coins).
--   Agent engagé ou engagement : 75 % au créateur, 15 % à la plateforme, 10 % aux communs ; agent rattaché à une
--   guilde, une quête ou un pod : 60 % au créateur, 25 % à la guilde hôte (à la plateforme hors guilde), 15 % à la
--   plateforme. Les parts plateforme et communs sont inscrites dans revenue_share_records sans être versées : le
--   portefeuille des communs est en $CTG, et y verser des crédits ou des Coins créerait des $CTG. Le créateur n'est
--   jamais facturé pour son propre agent. « sorte » = 'hire' inscrit aussi l'engagement (agent_hires).
-- • process_agent_payment n'est plus exécutable par un compte.
-- • agent_hires : un compte ne s'inscrit lui-même que pour un agent sans prix d'engagement (ou le sien).
-- • spend_user_coins cherche le profil par user_id, et débite sous condition.
-- • agents.deep_price est ajoutée si elle manque.
-- • revenue_share_records et agent_usage_records ne s'écrivent plus depuis un compte (n'importe qui y inscrivait
--   des revenus inventés).
-- Retour arrière : supabase/rollbacks/20270119280000_agent_payments.sql.

-- ─── 1. deep_price ─────────────────────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.agents ADD COLUMN IF NOT EXISTS deep_price integer;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agents_deep_price_check') THEN
    ALTER TABLE public.agents ADD CONSTRAINT agents_deep_price_check CHECK (deep_price IS NULL OR deep_price >= 0);
  END IF;
END $$;

-- ─── 2. pay_agent ──────────────────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.pay_agent(
  p_agent_id uuid,
  p_kind text,                       -- 'usage' ou 'hire'
  p_unit_agent_id uuid DEFAULT NULL, -- rattachement (unit_agents) pour un usage dans une guilde, une quête, un pod
  p_deep boolean DEFAULT false       -- réponse approfondie d'un agent externe, toujours en crédits
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  a record;
  ua record;
  v_currency text;
  v_price numeric;
  v_rows integer;
  v_creator numeric;
  v_host numeric := 0;
  v_commons numeric := 0;
  v_platform numeric;
  v_host_guild uuid;
  v_label text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;
  IF p_kind NOT IN ('usage', 'hire') THEN
    RAISE EXCEPTION 'Unknown payment kind' USING ERRCODE = '22023';
  END IF;

  SELECT id, name, creator_user_id, billing_currency, cost_per_use, hire_price, deep_price, agent_source
    INTO a FROM agents WHERE id = p_agent_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Agent not found' USING ERRCODE = 'P0002';
  END IF;

  IF p_unit_agent_id IS NOT NULL THEN
    IF p_kind <> 'usage' THEN
      RAISE EXCEPTION 'An attachment is only paid per use' USING ERRCODE = '22023';
    END IF;
    SELECT id, unit_type, unit_id INTO ua FROM unit_agents WHERE id = p_unit_agent_id AND agent_id = p_agent_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Attachment not found' USING ERRCODE = 'P0002';
    END IF;
    IF ua.unit_type = 'guild' THEN
      v_host_guild := ua.unit_id;
    END IF;
  ELSIF p_kind = 'usage' AND v_uid IS DISTINCT FROM a.creator_user_id
        AND NOT EXISTS (SELECT 1 FROM agent_hires WHERE user_id = v_uid AND agent_id = p_agent_id AND status = 'active') THEN
    RAISE EXCEPTION 'You have not hired this agent' USING ERRCODE = '42501';
  END IF;

  -- Prix et monnaie : la fiche de l'agent décide.
  IF p_kind = 'hire' THEN
    v_price := coalesce(a.hire_price, 0);
    v_currency := CASE WHEN a.billing_currency = 'coins' THEN 'coins' ELSE 'credits' END;
  ELSIF p_deep THEN
    IF a.agent_source IS DISTINCT FROM 'webhook' OR coalesce(a.deep_price, 0) <= 0 THEN
      RAISE EXCEPTION 'This agent has no deep mode' USING ERRCODE = '22023';
    END IF;
    v_price := a.deep_price;
    v_currency := 'credits';
  ELSE
    v_price := CASE WHEN a.billing_currency = 'free' THEN 0 ELSE coalesce(a.cost_per_use, 0) END;
    v_currency := CASE WHEN a.billing_currency = 'coins' THEN 'coins' ELSE 'credits' END;
  END IF;

  -- Son propre agent ne se paie pas.
  IF v_uid = a.creator_user_id THEN
    v_price := 0;
  END IF;
  IF v_currency = 'credits' THEN
    v_price := ceil(v_price);
  ELSE
    v_price := round(v_price, 2);
  END IF;

  IF p_kind = 'hire' THEN
    IF EXISTS (SELECT 1 FROM agent_hires WHERE user_id = v_uid AND agent_id = p_agent_id) THEN
      UPDATE agent_hires SET status = 'active' WHERE user_id = v_uid AND agent_id = p_agent_id;
      RETURN jsonb_build_object('charged', 0, 'currency', v_currency, 'already_hired', true);
    END IF;
  END IF;

  v_label := CASE WHEN p_kind = 'hire' THEN 'Agent hired: ' ELSE 'Agent: ' END || a.name;

  IF v_price > 0 THEN
    -- Débit du payeur, sous condition, et son journal.
    IF v_currency = 'credits' THEN
      PERFORM set_config('ctg.credits_debit', 'on', true);
      UPDATE profiles SET credits_balance = credits_balance - v_price::integer
       WHERE user_id = v_uid AND coalesce(credits_balance, 0) >= v_price;
      GET DIAGNOSTICS v_rows = ROW_COUNT;
      PERFORM set_config('ctg.credits_debit', '', true);
      IF v_rows = 0 THEN
        RAISE EXCEPTION 'Insufficient credits' USING ERRCODE = 'P0001', HINT = v_price::text;
      END IF;
      INSERT INTO credit_transactions (user_id, type, amount, source, related_entity_type, related_entity_id)
      VALUES (v_uid, CASE WHEN p_kind = 'hire' THEN 'AGENT_HIRE' ELSE 'AGENT_USE' END, -v_price::integer, v_label, 'agent', p_agent_id::text);
    ELSE
      UPDATE profiles SET coins_balance = coins_balance - v_price
       WHERE user_id = v_uid AND coalesce(coins_balance, 0) >= v_price;
      GET DIAGNOSTICS v_rows = ROW_COUNT;
      IF v_rows = 0 THEN
        RAISE EXCEPTION 'Insufficient coins' USING ERRCODE = 'P0001', HINT = v_price::text;
      END IF;
      INSERT INTO coin_transactions (user_id, amount, type, source, related_entity_type, related_entity_id)
      VALUES (v_uid, -v_price, 'spend', 'agent_' || p_kind, 'agent', p_agent_id);
    END IF;

    -- Parts, dans la monnaie payée ; les crédits sont entiers, le reste va à la plateforme.
    IF p_unit_agent_id IS NOT NULL THEN
      v_creator := CASE WHEN v_currency = 'credits' THEN floor(v_price * 0.60) ELSE round(v_price * 0.60, 2) END;
      v_host := CASE WHEN v_host_guild IS NULL THEN 0
                     WHEN v_currency = 'credits' THEN floor(v_price * 0.25) ELSE round(v_price * 0.25, 2) END;
    ELSE
      v_creator := CASE WHEN v_currency = 'credits' THEN floor(v_price * 0.75) ELSE round(v_price * 0.75, 2) END;
      v_commons := CASE WHEN v_currency = 'credits' THEN floor(v_price * 0.10) ELSE round(v_price * 0.10, 2) END;
    END IF;
    v_platform := v_price - v_creator - v_host - v_commons;

    IF v_creator > 0 AND a.creator_user_id IS NOT NULL THEN
      IF v_currency = 'credits' THEN
        UPDATE profiles SET credits_balance = coalesce(credits_balance, 0) + v_creator::integer WHERE user_id = a.creator_user_id;
        INSERT INTO credit_transactions (user_id, type, amount, source, related_entity_type, related_entity_id)
        VALUES (a.creator_user_id, 'AGENT_REVENUE', v_creator::integer, v_label, 'agent', p_agent_id::text);
      ELSE
        UPDATE profiles SET coins_balance = coalesce(coins_balance, 0) + v_creator WHERE user_id = a.creator_user_id;
        INSERT INTO coin_transactions (user_id, amount, type, source, related_entity_type, related_entity_id)
        VALUES (a.creator_user_id, v_creator, 'earn', 'agent_' || p_kind, 'agent', p_agent_id);
      END IF;
    END IF;

    IF v_host > 0 THEN
      IF v_currency = 'credits' THEN
        UPDATE guilds SET credits_balance = coalesce(credits_balance, 0) + v_host::integer WHERE id = v_host_guild;
      ELSE
        UPDATE guilds SET coins_balance = coalesce(coins_balance, 0) + v_host WHERE id = v_host_guild;
      END IF;
    END IF;

    INSERT INTO revenue_share_records (agent_id, beneficiary_type, beneficiary_id, share_pct, amount, currency)
    SELECT p_agent_id, s.t::billing_entity_type, s.id, s.pct, s.amount, v_currency
      FROM (VALUES
        ('user', a.creator_user_id, CASE WHEN p_unit_agent_id IS NULL THEN 75 ELSE 60 END, v_creator),
        ('guild', v_host_guild, 25, v_host),
        ('commons', NULL::uuid, 10, v_commons),
        ('platform', NULL::uuid, 15, v_platform)
      ) AS s(t, id, pct, amount)
     WHERE s.amount > 0;
  END IF;

  IF p_kind = 'hire' THEN
    INSERT INTO agent_hires (user_id, agent_id, status) VALUES (v_uid, p_agent_id, 'active');
  END IF;

  RETURN jsonb_build_object('charged', v_price, 'currency', v_currency);
END;
$$;

REVOKE ALL ON FUNCTION public.pay_agent(uuid, text, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pay_agent(uuid, text, uuid, boolean) TO authenticated, service_role;

-- ─── 3. process_agent_payment : plus exécutable par un compte ─────────────────────────────────────────────────
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
           WHERE n.nspname = 'public' AND p.proname = 'process_agent_payment'
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
  END LOOP;
END $$;

-- ─── 4. agent_hires : un engagement payant passe par pay_agent ────────────────────────────────────────────────
DROP POLICY IF EXISTS "agent_hires_insert_free_only" ON public.agent_hires;
CREATE POLICY "agent_hires_insert_free_only" ON public.agent_hires AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.agents ag
     WHERE ag.id = agent_hires.agent_id
       AND (coalesce(ag.hire_price, 0) = 0 OR ag.creator_user_id = (SELECT auth.uid()))
  ));

-- ─── 5. spend_user_coins : le profil du compte, débit sous condition ──────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.spend_user_coins(
  _amount integer,
  _type text,
  _source text DEFAULT NULL,
  _related_entity_type text DEFAULT NULL,
  _related_entity_id text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _user_id uuid := auth.uid();
  _rows integer;
BEGIN
  IF _user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF _amount IS NULL OR _amount <= 0 THEN
    RAISE EXCEPTION 'Amount must be positive' USING ERRCODE = '22023';
  END IF;

  UPDATE public.profiles SET coins_balance = coins_balance - _amount
   WHERE user_id = _user_id AND coalesce(coins_balance, 0) >= _amount;
  GET DIAGNOSTICS _rows = ROW_COUNT;
  IF _rows = 0 THEN
    RAISE EXCEPTION 'Insufficient coins balance';
  END IF;

  INSERT INTO public.coin_transactions (user_id, amount, type, source, related_entity_type, related_entity_id)
  VALUES (_user_id, -_amount, _type, _source, _related_entity_type, _related_entity_id);
END;
$$;
REVOKE ALL ON FUNCTION public.spend_user_coins(integer, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.spend_user_coins(integer, text, text, text, text) TO authenticated, service_role;

-- ─── 6. Journaux de facturation des agents : plus d'écriture depuis un compte ─────────────────────────────────
-- N'importe quel compte pouvait y inscrire des revenus ou des usages inventés ; seuls pay_agent et le serveur y
-- écrivent. Toutes les règles d'écriture tombent, y compris sous un autre nom (pg_policies) ; la lecture ne change pas.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT tablename, policyname FROM pg_policies
           WHERE schemaname = 'public' AND tablename IN ('revenue_share_records', 'agent_usage_records')
             AND cmd IN ('INSERT', 'UPDATE', 'DELETE', 'ALL')
  LOOP
    EXECUTE format('DROP POLICY %I ON public.%I', r.policyname, r.tablename);
  END LOOP;
END $$;
