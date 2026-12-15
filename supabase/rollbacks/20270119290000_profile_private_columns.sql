-- Annule 20270119290000_profile_private_columns.sql. ATTENTION : rend les soldes et l'identifiant Stripe de tous
-- lisibles par tous, visiteurs compris, et laisse chacun changer sa formule et son compteur d'agents. À n'utiliser
-- qu'avec le retour du code client d'avant (lecture directe des colonnes).
GRANT SELECT (credits_balance, coins_balance, ctg_balance, biopoints_balance,
              lifetime_credits_earned, lifetime_credits_spent, lifetime_credits_faded,
              stripe_account_id, stripe_connect_account_id)
  ON public.profiles TO anon, authenticated;
ALTER VIEW public.economy_stats SET (security_invoker = true);
DROP FUNCTION IF EXISTS public.my_profile_balances();
DROP FUNCTION IF EXISTS public.admin_profile_balances(integer);
DROP FUNCTION IF EXISTS public.ctg_leaderboard(integer);
DROP FUNCTION IF EXISTS public.guild_members_ctg_total(uuid);

-- Garde d'écriture telle que 20270119180000 la laissait.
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
    IF NOT (
      current_user NOT IN ('anon', 'authenticated') AND NEW.credits_balance IS NOT NULL AND (
        (NEW.credits_balance < coalesce(OLD.credits_balance, 0)
         AND (coalesce(current_setting('ctg.credits_debit', true), '') = 'on'
              OR coalesce(current_setting('ctg.quest_budget_escrow', true), '') = 'on'))
        OR (NEW.credits_balance > coalesce(OLD.credits_balance, 0)
            AND coalesce(current_setting('ctg.credits_refund', true), '') = 'on'))
    ) THEN
      NEW.credits_balance := OLD.credits_balance;
    END IF;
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
