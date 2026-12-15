-- Annule 20270119180000_quest_credit_escrow_funding.sql. À n'appliquer qu'avec le code d'avant (l'écran appelait
-- spend_user_credits puis insérait quest_funding lui-même ; refund_quest_funding rendait une table).
-- Ce retour arrière ROUVRE les trous corrigés : financement en crédits qui n'arrive pas au séquestre, spend_user_credits
-- qui ne débite pas la personne connectée, lignes quest_funding écrites depuis le navigateur puis remboursées sans
-- débit, budget du créateur jamais rendu, et mise en séquestre du budget sans débit quand le créateur publie lui-même
-- (garde des profils de 20270119140000, sans exception).
-- Les colonnes ajoutées (quest_funding.request_id, campaign_id, debit_transaction_id, refund_transaction_id,
-- refunded_amount ; quests.credit_budget_debited, credit_budget_settled) restent, avec leur contenu : elles sont la
-- seule trace des débits réels faits entre-temps. Les crédits rendus ou débités ne bougent pas.

DROP FUNCTION IF EXISTS public.fund_quest_credits(uuid, uuid, integer, uuid);

-- quest_funding : les règles d'écriture d'origine (20260210214623).
GRANT INSERT, UPDATE ON public.quest_funding TO authenticated;
DROP POLICY IF EXISTS "Users can fund quests" ON public.quest_funding;
CREATE POLICY "Users can fund quests" ON public.quest_funding FOR INSERT WITH CHECK (auth.uid() = funder_user_id);
DROP POLICY IF EXISTS "Quest owner or funder can update funding" ON public.quest_funding;
CREATE POLICY "Quest owner or funder can update funding" ON public.quest_funding FOR UPDATE USING (
  auth.uid() = funder_user_id OR EXISTS (SELECT 1 FROM public.quests WHERE id = quest_funding.quest_id AND created_by_user_id = auth.uid())
);

-- protect_profile_sensitive_fields : version de 20270119140000.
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

-- guard_quest_escrow_credits : version de 20270119130000.
CREATE OR REPLACE FUNCTION public.guard_quest_escrow_credits()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon')
     OR coalesce(current_setting('ctg.quest_escrow_rpc', true), '') = 'on' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.escrow_credits := 0;
    RETURN NEW;
  END IF;
  IF NEW.escrow_credits IS DISTINCT FROM OLD.escrow_credits THEN
    RAISE EXCEPTION 'quest_escrow.direct_write' USING ERRCODE = '42501',
      DETAIL = 'Le séquestre en crédits d''une quête ne s''écrit pas depuis le navigateur';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_guard_quest_escrow_credits ON public.quests;
-- Nommé pour passer avant trg_validate_quest_credit_budget (ordre alphabétique) : il compare ce que le navigateur
-- envoie, avant que la publication n'ajoute le budget.
CREATE TRIGGER trg_guard_quest_escrow_credits
  BEFORE INSERT OR UPDATE OF escrow_credits ON public.quests
  FOR EACH ROW EXECUTE FUNCTION public.guard_quest_escrow_credits();

-- validate_quest_credit_budget : version de 20270119130000.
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
      WHERE user_id = NEW.created_by_user_id
      FOR UPDATE;

      IF _creator_balance < COALESCE(NEW.credit_budget, 0) THEN
        RAISE EXCEPTION 'Insufficient credits to fund this quest. You have % credits but need %.', _creator_balance, NEW.credit_budget;
      END IF;

      -- Escrow the credits (a real debit, even when the creator is the one publishing)
      PERFORM set_config('ctg.quest_budget_escrow', 'on', true);
      UPDATE profiles
      SET credits_balance = credits_balance - NEW.credit_budget
      WHERE user_id = NEW.created_by_user_id;
      PERFORM set_config('ctg.quest_budget_escrow', '', true);

      INSERT INTO credit_transactions (user_id, type, amount, source, related_entity_type, related_entity_id)
      VALUES (NEW.created_by_user_id, 'QUEST_BUDGET_SPENT', -NEW.credit_budget, 'Quest budget escrowed', 'quest', NEW.id::text);

      NEW.escrow_credits := COALESCE(NEW.escrow_credits, 0) + NEW.credit_budget;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

-- spend_user_credits : version de 20260223154330.
CREATE OR REPLACE FUNCTION public.spend_user_credits(
  _amount integer,
  _type text,
  _source text DEFAULT NULL,
  _related_entity_type text DEFAULT NULL,
  _related_entity_id text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _user_id uuid := auth.uid();
  _current_balance integer;
  _expected_cost integer;
BEGIN
  IF _user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF _amount <= 0 THEN
    RAISE EXCEPTION 'Amount must be positive';
  END IF;

  -- Server-side cost validation: verify amount matches expected cost for known types
  _expected_cost := CASE _type
    WHEN 'EXTRA_QUEST_CREATION' THEN 10
    WHEN 'EXTRA_POD_CREATION' THEN 5
    WHEN 'BOOST_QUEST_VISIBILITY' THEN 15
    WHEN 'BOOST_SERVICE_VISIBILITY' THEN 15
    WHEN 'FEATURE_QUEST_7D' THEN 40
    WHEN 'BOOST_GUILD_EXPLORE' THEN 12
    WHEN 'BOOST_COURSE' THEN 8
    WHEN 'ENABLE_AI_PRO_SESSION' THEN 5
    WHEN 'REDUCE_COMMISSION_BY_1_PERCENT' THEN 25
    ELSE NULL -- unknown types pass through (for future extensibility)
  END;

  IF _expected_cost IS NOT NULL AND _amount != _expected_cost THEN
    RAISE EXCEPTION 'Invalid amount for type %. Expected %', _type, _expected_cost;
  END IF;

  SELECT COALESCE(credits_balance, 0) INTO _current_balance
  FROM profiles
  WHERE user_id = _user_id
  FOR UPDATE;

  IF _current_balance < _amount THEN
    RAISE EXCEPTION 'Insufficient credits';
  END IF;

  INSERT INTO credit_transactions (user_id, type, amount, source, related_entity_type, related_entity_id)
  VALUES (_user_id, _type, -_amount, _source, _related_entity_type, _related_entity_id);

  UPDATE profiles
  SET credits_balance = _current_balance - _amount
  WHERE user_id = _user_id;
END;
$$;
GRANT EXECUTE ON FUNCTION public.spend_user_credits(integer, text, text, text, text) TO PUBLIC;

-- refund_quest_funding : version de 20260217184121.
DROP FUNCTION IF EXISTS public.refund_quest_funding(uuid);
CREATE OR REPLACE FUNCTION public.refund_quest_funding(_quest_id UUID)
RETURNS TABLE(refunded_count INTEGER, refunded_total INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _actor_id UUID := auth.uid();
  _quest RECORD;
  _funding RECORD;
  _total_refunded INTEGER := 0;
  _count INTEGER := 0;
  _is_admin BOOLEAN;
BEGIN
  IF _actor_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  -- Get quest
  SELECT id, created_by_user_id, escrow_credits, funding_type INTO _quest
  FROM public.quests WHERE id = _quest_id;

  IF _quest IS NULL THEN
    RAISE EXCEPTION 'Quest not found';
  END IF;

  -- Check authorization: must be quest owner or platform admin
  _is_admin := public.has_role(_actor_id, 'admin');
  IF _quest.created_by_user_id != _actor_id AND NOT _is_admin THEN
    RAISE EXCEPTION 'Not authorized to refund this quest';
  END IF;

  -- Only refund credit-type funding
  IF _quest.funding_type != 'CREDITS' THEN
    RAISE EXCEPTION 'Only credit-funded quests can be refunded through this function';
  END IF;

  -- Process each unrefunded funding entry
  FOR _funding IN
    SELECT id, funder_user_id, amount
    FROM public.quest_funding
    WHERE quest_id = _quest_id
      AND status = 'PAID'
      AND type = 'CREDITS'
      AND refunded_at IS NULL
      AND funder_user_id IS NOT NULL
  LOOP
    -- Return credits to funder
    UPDATE public.profiles
    SET credits_balance = credits_balance + _funding.amount
    WHERE user_id = _funding.funder_user_id;

    -- Log the refund transaction
    INSERT INTO public.credit_transactions (user_id, type, amount, source, related_entity_type, related_entity_id)
    VALUES (_funding.funder_user_id, 'QUEST_FUNDING_REFUND', _funding.amount, 'Quest funding refunded', 'quest', _quest_id::text);

    -- Mark funding as refunded
    UPDATE public.quest_funding
    SET refunded_at = now(), status = 'REFUNDED', updated_at = now()
    WHERE id = _funding.id;

    _total_refunded := _total_refunded + _funding.amount;
    _count := _count + 1;
  END LOOP;

  -- Also refund the creator's initial credit_budget if escrow > 0
  -- Reset escrow to 0
  UPDATE public.quests
  SET escrow_credits = 0, fundraising_cancelled = true, updated_at = now()
  WHERE id = _quest_id;

  RETURN QUERY SELECT _count, _total_refunded;
END;
$function$;
GRANT EXECUTE ON FUNCTION public.refund_quest_funding(uuid) TO PUBLIC;
