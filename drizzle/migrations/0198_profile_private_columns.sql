-- Profils : soldes, Stripe, formule et compteur d'agents (reprise de #161 et #162, audit du 14/11 ; 2026-12-15).
--
-- 1. Écriture. La garde des profils (20270119180000) laissait encore un compte changer lui-même sa formule
--    (current_plan_code) et remettre à zéro son compteur mensuel d'agents (agent_interactions_this_month), donc
--    dépasser sans payer le quota d'interactions de sa formule. Ils rejoignent les soldes et Stripe.
-- 2. Lecture. N'importe quel visiteur, même sans compte, lisait les crédits, Coins, $CTG et biopoints de tous les
--    profils, et l'identifiant de compte Stripe des prestataires. Ces colonnes ne sont plus lisibles par les comptes
--    ni les visiteurs (profiles est lu colonne par colonne depuis le retrait des e-mails) ; on les lit par :
--   my_profile_balances()        ses propres soldes ;
--   admin_profile_balances(n)    les plus gros soldes de crédits et le nombre de détenteurs (admins) ;
--   ctg_leaderboard(n)           le classement public des $CTG, comme l'écran le montrait déjà ;
--   guild_members_ctg_total(id)  le total des $CTG des membres d'une guilde (comptes connectés).
-- L'XP, les parts et le poids de gouvernance restent publics (réputation et transparence coopérative).
-- La vue economy_stats (tableau public, totaux seulement) lit désormais avec les droits de son propriétaire.
-- Le serveur (clé de service) lit toujours tout : paiements Stripe, webhooks, retraits.

CREATE OR REPLACE FUNCTION public.my_profile_balances()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'credits_balance', coalesce(p.credits_balance, 0),
    'coins_balance', coalesce(p.coins_balance, 0),
    'ctg_balance', coalesce(p.ctg_balance, 0),
    'biopoints_balance', coalesce(p.biopoints_balance, 0)
  )
  FROM profiles p
  WHERE p.user_id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.admin_profile_balances(p_limit integer DEFAULT 50)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM user_roles WHERE user_id = auth.uid() AND role IN ('admin', 'superadmin')
  ) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'holders', (SELECT count(*) FROM profiles WHERE credits_balance > 0),
    'rows', coalesce((
      SELECT jsonb_agg(r ORDER BY r.credits_balance DESC NULLS LAST)
      FROM (
        SELECT user_id, name, avatar_url, credits_balance
        FROM profiles
        ORDER BY credits_balance DESC NULLS LAST
        LIMIT least(greatest(coalesce(p_limit, 50), 1), 500)
      ) r
    ), '[]'::jsonb)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.ctg_leaderboard(p_limit integer DEFAULT 20)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(jsonb_agg(r ORDER BY r.ctg_balance DESC), '[]'::jsonb)
  FROM (
    SELECT user_id, name, avatar_url, headline, ctg_balance
    FROM profiles
    WHERE ctg_balance > 0
    ORDER BY ctg_balance DESC
    LIMIT least(greatest(coalesce(p_limit, 20), 1), 100)
  ) r;
$$;

CREATE OR REPLACE FUNCTION public.guild_members_ctg_total(p_guild_id uuid)
RETURNS numeric
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN auth.uid() IS NULL THEN NULL ELSE (
    SELECT coalesce(sum(p.ctg_balance), 0)::numeric
    FROM profiles p
    WHERE p.user_id IN (SELECT gm.user_id FROM guild_members gm WHERE gm.guild_id = p_guild_id)
  ) END;
$$;

REVOKE ALL ON FUNCTION public.my_profile_balances() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_profile_balances(integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.guild_members_ctg_total(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ctg_leaderboard(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.my_profile_balances() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_profile_balances(integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.guild_members_ctg_total(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ctg_leaderboard(integer) TO anon, authenticated, service_role;

-- Totaux de l'économie : la vue lisait les soldes avec les droits du lecteur.
DO $$
BEGIN
  IF to_regclass('public.economy_stats') IS NOT NULL THEN
    EXECUTE 'ALTER VIEW public.economy_stats SET (security_invoker = false)';
  END IF;
END $$;

-- Les colonnes elles-mêmes.
DO $$
DECLARE c text;
BEGIN
  FOREACH c IN ARRAY ARRAY['credits_balance', 'coins_balance', 'ctg_balance', 'biopoints_balance',
                           'lifetime_credits_earned', 'lifetime_credits_spent', 'lifetime_credits_faded',
                           'stripe_account_id', 'stripe_connect_account_id'] LOOP
    IF EXISTS (SELECT 1 FROM information_schema.columns
               WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = c) THEN
      EXECUTE format('REVOKE SELECT (%I) ON public.profiles FROM PUBLIC, anon, authenticated', c);
    END IF;
  END LOOP;
END $$;

-- ─── Garde d'écriture : formule et compteur d'agents ───────────────────────────────────────────────
-- Reprise de 20270119180000 ; s'ajoutent current_plan_code et agent_interactions_*.
CREATE OR REPLACE FUNCTION public.protect_profile_sensitive_fields()
  RETURNS trigger
  LANGUAGE plpgsql
  SECURITY INVOKER
  SET search_path TO 'public'
AS $$
BEGIN
  -- B. Écriture directe d'un compte (navigateur, PostgREST) : soldes, Stripe, formule et compteur d'agents ne
  --    bougent pas (la formule suit user_subscriptions, le compteur est tenu par agent-chat). Une fonction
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
      NEW.current_plan_code := 'FREE';
      NEW.agent_interactions_this_month := 0;
      NEW.agent_interactions_reset_at := NULL;
    ELSE
      NEW.coins_balance := OLD.coins_balance;
      NEW.ctg_balance := OLD.ctg_balance;
      NEW.biopoints_balance := OLD.biopoints_balance;
      NEW.last_ctg_demurrage_at := OLD.last_ctg_demurrage_at;
      NEW.stripe_account_id := OLD.stripe_account_id;
      NEW.stripe_connect_account_id := OLD.stripe_connect_account_id;
      NEW.stripe_connect_onboarded := OLD.stripe_connect_onboarded;
      NEW.stripe_onboarding_complete := OLD.stripe_onboarding_complete;
      NEW.current_plan_code := OLD.current_plan_code;
      NEW.agent_interactions_this_month := OLD.agent_interactions_this_month;
      NEW.agent_interactions_reset_at := OLD.agent_interactions_reset_at;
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
DROP TRIGGER IF EXISTS protect_profile_sensitive_fields_trigger ON public.profiles;
CREATE TRIGGER protect_profile_sensitive_fields_trigger
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_sensitive_fields();
