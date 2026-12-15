-- Retraits de Coins en euros : plus d'argent réel sans Coins gagnés (constaté dans le dépôt le 2026-12-15).
--
-- Avant, tout compte connecté pouvait, en quatre temps, se faire virer des euros par Stripe :
--   1. écrire son propre coins_balance (la garde des profils ne le figeait pas) ;
--   2. insérer une demande de retrait dont il choisissait le montant en euros (amount_fiat venait du navigateur) ;
--   3. appeler lui-même process-gameb-withdrawal, qui acceptait n'importe quel compte, sans approbation,
--      et ne débitait le solde qu'après le virement, sans verrou (deux appels simultanés passaient) ;
--   4. écrire des lignes de coin_transactions à son nom.
-- ctg_wallets_update_own / ctg_wallets_insert_own laissaient aussi chacun écrire son propre solde $CTG, que
-- trg_sync_ctg_balance recopie dans profiles.ctg_balance.
--
-- Désormais :
--   1. protect_profile_sensitive_fields garde aussi Coins, $CTG, biopoints et les colonnes Stripe contre toute
--      écriture directe d'un compte (rôles anon / authenticated, donc le navigateur et PostgREST), à la
--      création comme à la modification. Les fonctions de la base (SECURITY DEFINER, propriétaire postgres) et
--      le serveur (service_role) écrivent normalement : paiement d'agent, cotisation en Coins, achat de Coins…
--      La garde devient SECURITY INVOKER pour voir ce rôle. Les crédits, l'XP et les parts gardent la règle
--      d'avant (jamais sur son propre profil, même par une fonction) ; securite/xp-credits la reprend.
--   2. ctg_wallets, coin_transactions et coin_withdrawal_requests ne s'écrivent plus depuis un compte :
--      toutes leurs règles d'écriture tombent et les droits INSERT / UPDATE / DELETE sont retirés.
--   3. request_coin_withdrawal(nombre de Coins) : la base lit l'appelant, calcule les euros au taux de
--      référence (cooperative_settings.coins_eur_rate, celui de l'écran et de l'achat de Coins), réserve le
--      solde sous verrou (débit immédiat, écrit dans coin_transactions) et crée la demande « pending ».
--   4. decide_coin_withdrawal : un admin de la plateforme approuve, ou refuse et la réserve revient.
--   5. claim / complete / fail_coin_withdrawal (serveur seulement) : process-gameb-withdrawal passe une demande
--      approuvée à « processing » avant d'appeler Stripe (un second appel échoue), puis « completed » ou
--      « failed » (la réserve revient).
--   6. credit_coins_topup (serveur seulement) : l'achat de Coins par Stripe crédite une seule fois par session
--      de paiement, même si Stripe relivre l'événement.
-- Les demandes antérieures n'ont rien réservé : elles ne s'approuvent ni ne se versent (reserved_at vide) ;
-- un admin peut seulement les refuser, sans remboursement puisque rien n'a été débité.

-- ─── 1. Garde des profils ─────────────────────────────────────────────────────────────────────────────────────
-- Liste A reprise de 20270118160000_one_vote_per_member.sql, à l'identique. Liste B nouvelle.
CREATE OR REPLACE FUNCTION public.protect_profile_sensitive_fields()
  RETURNS trigger
  LANGUAGE plpgsql
  SECURITY INVOKER
  SET search_path TO 'public'
AS $$
BEGIN
  -- B. Écriture directe d'un compte (navigateur, PostgREST) : soldes et Stripe ne bougent pas. Une fonction
  --    de la base (SECURITY DEFINER) ou le serveur écrit sous un autre rôle et passe.
  IF current_user IN ('anon', 'authenticated') THEN
    IF TG_OP = 'INSERT' THEN
      NEW.coins_balance := 0;
      NEW.ctg_balance := 0;
      NEW.biopoints_balance := 0;
      NEW.last_ctg_demurrage_at := NULL;
      NEW.stripe_account_id := NULL;
      NEW.stripe_connect_account_id := NULL;
      NEW.stripe_connect_onboarded := false;
      NEW.stripe_onboarding_complete := false;
    ELSE
      NEW.coins_balance := OLD.coins_balance;
      NEW.ctg_balance := OLD.ctg_balance;
      NEW.biopoints_balance := OLD.biopoints_balance;
      NEW.last_ctg_demurrage_at := OLD.last_ctg_demurrage_at;
      NEW.stripe_account_id := OLD.stripe_account_id;
      NEW.stripe_connect_account_id := OLD.stripe_connect_account_id;
      NEW.stripe_connect_onboarded := OLD.stripe_connect_onboarded;
      NEW.stripe_onboarding_complete := OLD.stripe_onboarding_complete;
    END IF;
  END IF;

  IF TG_OP <> 'UPDATE' THEN
    RETURN NEW;
  END IF;

  -- A. Son propre profil, quel que soit le chemin (règle d'avant).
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

DROP TRIGGER IF EXISTS protect_profile_sensitive_fields_trigger ON public.profiles;
CREATE TRIGGER protect_profile_sensitive_fields_trigger
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_sensitive_fields();

-- ─── 2. Portefeuilles et grands livres : plus d'écriture depuis un compte ─────────────────────────────────────
-- Toutes les règles d'écriture, y compris celles que Lovable aurait ajoutées sous un autre nom (pg_policies).
-- Les règles de lecture restent.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT policyname, tablename FROM pg_policies
           WHERE schemaname = 'public'
             AND tablename IN ('ctg_wallets', 'coin_transactions', 'coin_withdrawal_requests')
             AND cmd IN ('INSERT', 'UPDATE', 'DELETE', 'ALL')
  LOOP
    EXECUTE format('DROP POLICY %I ON public.%I', r.policyname, r.tablename);
  END LOOP;
END $$;
REVOKE INSERT, UPDATE, DELETE ON public.ctg_wallets FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.coin_transactions FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.coin_withdrawal_requests FROM PUBLIC, anon, authenticated;

-- Une écriture du grand livre qui ne doit arriver qu'une fois (session Stripe, réserve d'un retrait…).
ALTER TABLE public.coin_transactions ADD COLUMN IF NOT EXISTS idempotency_key text;
CREATE UNIQUE INDEX IF NOT EXISTS coin_transactions_idempotency_key_unique
  ON public.coin_transactions (idempotency_key) WHERE idempotency_key IS NOT NULL;

-- Une demande dont les Coins ont été réservés, et rendus le cas échéant.
ALTER TABLE public.coin_withdrawal_requests
  ADD COLUMN IF NOT EXISTS reserved_at timestamptz,
  ADD COLUMN IF NOT EXISTS refunded_at timestamptz;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'coin_withdrawal_requests_amounts_positive') THEN
    ALTER TABLE public.coin_withdrawal_requests ADD CONSTRAINT coin_withdrawal_requests_amounts_positive
      CHECK (amount_tokens > 0 AND amount_fiat > 0) NOT VALID;
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS coin_withdrawal_requests_status_idx ON public.coin_withdrawal_requests (status, created_at);

-- ─── 3. Taux de référence ─────────────────────────────────────────────────────────────────────────────────────
-- cooperative_settings.coins_eur_rate (texte ou nombre), le taux de l'écran (useCoinsRate) et de l'achat de
-- Coins (create-checkout). NULL s'il manque ou n'est pas un nombre positif : aucun retrait sans taux.
CREATE OR REPLACE FUNCTION public.coins_eur_rate()
RETURNS numeric
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_raw jsonb;
  v_rate numeric;
BEGIN
  SELECT value INTO v_raw FROM cooperative_settings WHERE key = 'coins_eur_rate';
  IF v_raw IS NULL THEN RETURN NULL; END IF;
  BEGIN
    v_rate := CASE jsonb_typeof(v_raw)
                WHEN 'number' THEN (v_raw #>> '{}')::numeric
                WHEN 'string' THEN trim(v_raw #>> '{}')::numeric
              END;
  EXCEPTION WHEN invalid_text_representation THEN
    RETURN NULL;
  END;
  IF v_rate IS NULL OR v_rate <= 0 THEN RETURN NULL; END IF;
  RETURN v_rate;
END $$;
REVOKE ALL ON FUNCTION public.coins_eur_rate() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.coins_eur_rate() TO anon, authenticated, service_role;

-- ─── 4. Rendre une réserve (interne) ──────────────────────────────────────────────────────────────────────────
-- Une seule fois par demande, et seulement si la demande avait réservé ses Coins.
CREATE OR REPLACE FUNCTION public.coin_withdrawal_release(p_withdrawal_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  w coin_withdrawal_requests%ROWTYPE;
  v_tx uuid;
BEGIN
  SELECT * INTO w FROM coin_withdrawal_requests WHERE id = p_withdrawal_id FOR UPDATE;
  IF NOT FOUND OR w.reserved_at IS NULL OR w.refunded_at IS NOT NULL THEN
    RETURN false;
  END IF;
  INSERT INTO coin_transactions (user_id, amount, type, source, fiat_backing_amount, fiat_currency,
                                 related_entity_type, related_entity_id, idempotency_key)
  VALUES (w.user_id, w.amount_tokens, 'withdrawal_refund', 'Retrait non versé : Coins rendus',
          w.amount_fiat, w.currency, 'withdrawal', w.id, 'withdrawal_refund:' || w.id)
  ON CONFLICT (idempotency_key) WHERE idempotency_key IS NOT NULL DO NOTHING
  RETURNING id INTO v_tx;
  IF v_tx IS NULL THEN
    RETURN false;
  END IF;
  UPDATE profiles SET coins_balance = coins_balance + w.amount_tokens WHERE user_id = w.user_id;
  UPDATE coin_withdrawal_requests SET refunded_at = now(), updated_at = now() WHERE id = w.id;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.coin_withdrawal_release(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- ─── 5. Demander un retrait ───────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.request_coin_withdrawal(p_amount_tokens numeric)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_rate numeric;
  v_fiat numeric;
  v_profile record;
  v_id uuid := gen_random_uuid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'coin_withdrawal.not_signed_in' USING ERRCODE = '42501';
  END IF;
  IF p_amount_tokens IS NULL OR p_amount_tokens <= 0 OR p_amount_tokens >= 1e9
     OR p_amount_tokens <> round(p_amount_tokens, 2) THEN
    RAISE EXCEPTION 'coin_withdrawal.invalid_amount' USING ERRCODE = '22023';
  END IF;

  v_rate := public.coins_eur_rate();
  IF v_rate IS NULL THEN
    RAISE EXCEPTION 'coin_withdrawal.rate_missing' USING ERRCODE = 'P0001';
  END IF;
  -- Les euros se calculent ici, comme toEur à l'écran : Coins × taux, au centime.
  v_fiat := round(p_amount_tokens * v_rate, 2);
  IF v_fiat < 1 THEN
    RAISE EXCEPTION 'coin_withdrawal.below_minimum' USING ERRCODE = 'P0001';
  END IF;

  -- Verrou sur le profil : deux demandes simultanées ne réservent pas les mêmes Coins.
  SELECT coins_balance, stripe_account_id, stripe_onboarding_complete INTO v_profile
  FROM profiles WHERE user_id = v_uid FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'coin_withdrawal.no_profile' USING ERRCODE = 'P0001';
  END IF;
  IF v_profile.stripe_account_id IS NULL OR NOT coalesce(v_profile.stripe_onboarding_complete, false) THEN
    RAISE EXCEPTION 'coin_withdrawal.connect_required' USING ERRCODE = 'P0001';
  END IF;
  IF coalesce(v_profile.coins_balance, 0) < p_amount_tokens THEN
    RAISE EXCEPTION 'coin_withdrawal.insufficient_balance' USING ERRCODE = 'P0001';
  END IF;

  UPDATE profiles SET coins_balance = coins_balance - p_amount_tokens WHERE user_id = v_uid;

  INSERT INTO coin_withdrawal_requests (id, user_id, amount_tokens, amount_fiat, currency, status,
                                        stripe_connect_account_id, reserved_at)
  VALUES (v_id, v_uid, p_amount_tokens, v_fiat, 'EUR', 'pending', v_profile.stripe_account_id, now());

  INSERT INTO coin_transactions (user_id, amount, type, source, fiat_backing_amount, fiat_currency,
                                 related_entity_type, related_entity_id, idempotency_key)
  VALUES (v_uid, -p_amount_tokens, 'withdrawal', 'Retrait demandé : Coins réservés', v_fiat, 'EUR',
          'withdrawal', v_id, 'withdrawal:' || v_id);

  RETURN jsonb_build_object('id', v_id, 'status', 'pending', 'amount_tokens', p_amount_tokens,
                            'amount_fiat', v_fiat, 'currency', 'EUR');
END $$;
REVOKE ALL ON FUNCTION public.request_coin_withdrawal(numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_coin_withdrawal(numeric) TO authenticated;

-- ─── 6. Décision d'un admin de la plateforme ──────────────────────────────────────────────────────────────────
-- Un admin ou superadmin connecté, ou le serveur / l'éditeur SQL (aucun compte). Seulement une demande
-- « pending » ; une demande antérieure à cette migration (rien réservé) ne peut qu'être refusée.
CREATE OR REPLACE FUNCTION public.decide_coin_withdrawal(p_withdrawal_id uuid, p_approve boolean, p_note text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  w coin_withdrawal_requests%ROWTYPE;
  v_status text;
BEGIN
  IF v_uid IS NOT NULL THEN
    IF NOT (public.has_role(v_uid, 'admin') OR public.has_role(v_uid, 'superadmin')) THEN
      RAISE EXCEPTION 'coin_withdrawal.admin_required' USING ERRCODE = '42501';
    END IF;
  ELSIF coalesce(auth.role(), '') IN ('anon', 'authenticated') THEN
    RAISE EXCEPTION 'coin_withdrawal.admin_required' USING ERRCODE = '42501';
  END IF;
  IF p_approve IS NULL THEN
    RAISE EXCEPTION 'coin_withdrawal.invalid_decision' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO w FROM coin_withdrawal_requests WHERE id = p_withdrawal_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'coin_withdrawal.not_found' USING ERRCODE = 'P0002';
  END IF;
  IF w.status <> 'pending' THEN
    RAISE EXCEPTION 'coin_withdrawal.not_pending' USING ERRCODE = 'P0001';
  END IF;
  IF p_approve AND w.reserved_at IS NULL THEN
    RAISE EXCEPTION 'coin_withdrawal.not_reserved' USING ERRCODE = 'P0001',
      DETAIL = 'Demande antérieure au 2026-12-15 : aucun Coin réservé, elle ne peut qu''être refusée';
  END IF;

  v_status := CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END;
  UPDATE coin_withdrawal_requests
  SET status = v_status, reviewed_by_user_id = v_uid, reviewed_at = now(),
      admin_note = coalesce(left(p_note, 1000), admin_note), updated_at = now()
  WHERE id = w.id;
  IF NOT p_approve THEN
    PERFORM public.coin_withdrawal_release(w.id);
  END IF;
  RETURN jsonb_build_object('id', w.id, 'status', v_status);
END $$;
REVOKE ALL ON FUNCTION public.decide_coin_withdrawal(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decide_coin_withdrawal(uuid, boolean, text) TO authenticated, service_role;

-- ─── 7. Versement (serveur seulement, appelé par process-gameb-withdrawal) ────────────────────────────────────
-- Prise en charge : « approved » → « processing » en une écriture, avant tout appel à Stripe. Rend ce que le
-- versement doit envoyer, relu en base, et le compte Stripe du profil.
CREATE OR REPLACE FUNCTION public.claim_coin_withdrawal(p_withdrawal_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  w coin_withdrawal_requests%ROWTYPE;
  v_account text;
  v_ready boolean;
BEGIN
  UPDATE coin_withdrawal_requests
  SET status = 'processing', processed_at = now(), updated_at = now()
  WHERE id = p_withdrawal_id AND status = 'approved' AND reserved_at IS NOT NULL AND refunded_at IS NULL
  RETURNING * INTO w;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'coin_withdrawal.not_approved' USING ERRCODE = 'P0001';
  END IF;
  SELECT stripe_account_id, coalesce(stripe_onboarding_complete, false) INTO v_account, v_ready
  FROM profiles WHERE user_id = w.user_id;
  RETURN jsonb_build_object('id', w.id, 'user_id', w.user_id, 'amount_tokens', w.amount_tokens,
                            'amount_fiat', w.amount_fiat, 'currency', w.currency,
                            'stripe_account_id', v_account, 'onboarding_complete', coalesce(v_ready, false));
END $$;

CREATE OR REPLACE FUNCTION public.complete_coin_withdrawal(p_withdrawal_id uuid, p_transfer_id text)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_transfer_id IS NULL OR p_transfer_id = '' THEN
    RAISE EXCEPTION 'coin_withdrawal.transfer_required' USING ERRCODE = '22023';
  END IF;
  UPDATE coin_withdrawal_requests
  SET status = 'completed', completed_at = now(), stripe_transfer_id = p_transfer_id, updated_at = now()
  WHERE id = p_withdrawal_id AND status = 'processing';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'coin_withdrawal.not_processing' USING ERRCODE = 'P0001';
  END IF;
  RETURN jsonb_build_object('id', p_withdrawal_id, 'status', 'completed');
END $$;

-- Échec sûr (rien n'est parti chez Stripe) : « failed », et les Coins reviennent.
CREATE OR REPLACE FUNCTION public.fail_coin_withdrawal(p_withdrawal_id uuid, p_note text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE coin_withdrawal_requests
  SET status = 'failed', admin_note = coalesce(left(p_note, 1000), admin_note), updated_at = now()
  WHERE id = p_withdrawal_id AND status = 'processing';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'coin_withdrawal.not_processing' USING ERRCODE = 'P0001';
  END IF;
  PERFORM public.coin_withdrawal_release(p_withdrawal_id);
  RETURN jsonb_build_object('id', p_withdrawal_id, 'status', 'failed');
END $$;

-- ─── 8. Achat de Coins par Stripe (serveur seulement, appelé par stripe-webhook) ──────────────────────────────
-- Une session de paiement ne crédite qu'une fois : la ligne du grand livre porte la session, unique.
CREATE OR REPLACE FUNCTION public.credit_coins_topup(p_user_id uuid, p_coins numeric, p_eur numeric, p_checkout_session_id text)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tx uuid;
BEGIN
  IF p_user_id IS NULL OR p_checkout_session_id IS NULL OR p_checkout_session_id = ''
     OR p_coins IS NULL OR p_coins <= 0 OR p_coins >= 1e9 THEN
    RAISE EXCEPTION 'coins_topup.invalid' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM profiles WHERE user_id = p_user_id) THEN
    RAISE EXCEPTION 'coins_topup.no_profile' USING ERRCODE = 'P0002';
  END IF;
  INSERT INTO coin_transactions (user_id, amount, type, source, fiat_backing_amount, fiat_currency, idempotency_key)
  VALUES (p_user_id, p_coins, 'fiat_deposit',
          format('Coins achetés : %s Coins pour %s €', p_coins, round(coalesce(p_eur, 0), 2)),
          round(coalesce(p_eur, 0), 2), 'EUR', 'stripe_checkout:' || p_checkout_session_id)
  ON CONFLICT (idempotency_key) WHERE idempotency_key IS NOT NULL DO NOTHING
  RETURNING id INTO v_tx;
  IF v_tx IS NULL THEN
    RETURN jsonb_build_object('credited', false, 'duplicate', true);
  END IF;
  UPDATE profiles SET coins_balance = coins_balance + p_coins WHERE user_id = p_user_id;
  RETURN jsonb_build_object('credited', true, 'duplicate', false, 'transaction_id', v_tx);
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['public.claim_coin_withdrawal(uuid)', 'public.complete_coin_withdrawal(uuid, text)',
                           'public.fail_coin_withdrawal(uuid, text)', 'public.credit_coins_topup(uuid, numeric, numeric, text)']
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;

-- ─── 9. spend_user_coins : un montant négatif ne crédite plus ─────────────────────────────────────────────────
-- Les fonctions de la base sont désormais le seul chemin vers coins_balance : celle-ci, exécutable par tout
-- compte connecté, aurait crédité qui lui passait un montant négatif. Reprise de 20260319113104 à l'identique
-- (y compris la recherche par profiles.id, voir le rapport de la PR), plus le refus d'un montant nul ou négatif.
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
  _user_id uuid;
  _balance numeric;
BEGIN
  _user_id := auth.uid();
  IF _user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF _amount IS NULL OR _amount <= 0 THEN
    RAISE EXCEPTION 'Amount must be positive' USING ERRCODE = '22023';
  END IF;

  SELECT coins_balance INTO _balance FROM public.profiles WHERE id = _user_id;
  IF _balance IS NULL OR _balance < _amount THEN
    RAISE EXCEPTION 'Insufficient coins balance';
  END IF;

  UPDATE public.profiles SET coins_balance = coins_balance - _amount WHERE id = _user_id;

  INSERT INTO public.coin_transactions (user_id, amount, type, source, related_entity_type, related_entity_id)
  VALUES (_user_id, -_amount, _type, _source, _related_entity_type, _related_entity_id);
END;
$$;
