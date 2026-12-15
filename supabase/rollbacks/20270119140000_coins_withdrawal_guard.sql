-- Annule 20270119140000_coins_withdrawal_guard.sql.
-- ATTENTION : rouvre la faille du 2026-12-15 (chacun réécrit ses soldes de Coins et de $CTG, choisit le montant
-- en euros de son retrait et écrit le grand livre à son nom). À redéployer avec les anciennes versions de
-- process-gameb-withdrawal, stripe-webhook et de l'écran Portefeuille, qui appellent les anciennes écritures.
-- Les règles d'écriture que Lovable aurait ajoutées sous un autre nom et que la migration a supprimées ne sont
-- pas recréées : relever pg_policies avant la migration si on veut les retrouver.
-- Les colonnes idempotency_key, reserved_at et refunded_at restent (elles portent des données).

-- 1. Les demandes en attente ou approuvées qui avaient réservé des Coins : la réserve revient avant que les
--    fonctions disparaissent, sinon ces Coins resteraient débités sans retrait possible.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT id FROM public.coin_withdrawal_requests
           WHERE status IN ('pending', 'approved') AND reserved_at IS NOT NULL AND refunded_at IS NULL
  LOOP
    UPDATE public.coin_withdrawal_requests
    SET status = 'rejected', admin_note = coalesce(admin_note || ' — ', '') || 'Annulée au retour arrière : Coins rendus',
        updated_at = now()
    WHERE id = r.id;
    PERFORM public.coin_withdrawal_release(r.id);
  END LOOP;
END $$;

-- 2. Fonctions nouvelles.
DROP FUNCTION IF EXISTS public.request_coin_withdrawal(numeric);
DROP FUNCTION IF EXISTS public.decide_coin_withdrawal(uuid, boolean, text);
DROP FUNCTION IF EXISTS public.claim_coin_withdrawal(uuid);
DROP FUNCTION IF EXISTS public.complete_coin_withdrawal(uuid, text);
DROP FUNCTION IF EXISTS public.fail_coin_withdrawal(uuid, text);
DROP FUNCTION IF EXISTS public.credit_coins_topup(uuid, numeric, numeric, text);
DROP FUNCTION IF EXISTS public.coin_withdrawal_release(uuid);
DROP FUNCTION IF EXISTS public.coins_eur_rate();

ALTER TABLE public.coin_withdrawal_requests DROP CONSTRAINT IF EXISTS coin_withdrawal_requests_amounts_positive;

-- 3. Règles et droits d'écriture d'avant.
GRANT INSERT, UPDATE, DELETE ON public.ctg_wallets TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.coin_transactions TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.coin_withdrawal_requests TO anon, authenticated;

DROP POLICY IF EXISTS "ctg_wallets_insert_own" ON public.ctg_wallets;
CREATE POLICY "ctg_wallets_insert_own" ON public.ctg_wallets
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "ctg_wallets_update_own" ON public.ctg_wallets;
CREATE POLICY "ctg_wallets_update_own" ON public.ctg_wallets
  FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Insert gameb transactions" ON public.coin_transactions;
CREATE POLICY "Insert gameb transactions" ON public.coin_transactions
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users create withdrawals" ON public.coin_withdrawal_requests;
CREATE POLICY "Users create withdrawals" ON public.coin_withdrawal_requests
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "Admins manage withdrawals" ON public.coin_withdrawal_requests;
CREATE POLICY "Admins manage withdrawals" ON public.coin_withdrawal_requests
  FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'admin'));

-- 4. Garde des profils d'avant (20270118160000_one_vote_per_member.sql), sur la seule modification.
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

DROP TRIGGER IF EXISTS protect_profile_sensitive_fields_trigger ON public.profiles;
CREATE TRIGGER protect_profile_sensitive_fields_trigger
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_sensitive_fields();

-- 5. spend_user_coins d'avant (20260319113104), sans refus des montants négatifs.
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

  SELECT coins_balance INTO _balance FROM public.profiles WHERE id = _user_id;
  IF _balance IS NULL OR _balance < _amount THEN
    RAISE EXCEPTION 'Insufficient coins balance';
  END IF;

  UPDATE public.profiles SET coins_balance = coins_balance - _amount WHERE id = _user_id;

  INSERT INTO public.coin_transactions (user_id, amount, type, source, related_entity_type, related_entity_id)
  VALUES (_user_id, -_amount, _type, _source, _related_entity_type, _related_entity_id);
END;
$$;
