-- Soldes et comptes Stripe des profils (audit du 14/11, S4).
--
-- 1. Écriture. protect_profile_sensitive_fields ne protégeait ni coins_balance, ni ctg_balance, ni le plan,
--    ni les comptes Stripe : chacun pouvait écrire son propre solde de Coins depuis le navigateur. Il
--    protégeait en revanche les autres soldes même quand une fonction vérifiée de la base les modifiait
--    (« auth.uid() = user_id » vaut aussi à l'intérieur d'une fonction SECURITY DEFINER) : un paiement
--    d'agent ou une XP gagnée sur son propre profil était annulé en silence.
--    Désormais la garde regarde qui écrit : une écriture directe d'un compte (rôles anon / authenticated)
--    garde les anciennes valeurs ; une fonction de la base (propriétaire postgres) ou le serveur
--    (service_role) écrit normalement. La fonction de garde devient SECURITY INVOKER pour voir ce rôle.
-- 2. Lecture. Les identifiants de compte Stripe ne sont plus lisibles que par le serveur : seules des
--    fonctions serveur (paiements, Stripe Connect) les lisent, avec la clé de service.
--
-- Les champs protégés sont pris dans la liste ci-dessous parmi les colonnes qui existent vraiment,
-- pour qu'une colonne absente ne fasse pas échouer toutes les mises à jour de profil.

DO $$
DECLARE
  v_fields text[] := ARRAY[
    -- soldes et compteurs
    'credits_balance', 'coins_balance', 'ctg_balance', 'biopoints_balance',
    'lifetime_credits_earned', 'lifetime_credits_spent', 'lifetime_credits_faded',
    'demurrage_exempt', 'last_demurrage_at', 'last_ctg_demurrage_at',
    -- XP
    'xp', 'xp_total', 'xp_level', 'xp_recent_12m', 'xp_pending', 'last_xp_recalculated_at', 'contribution_index',
    'stewardship_xp', 'maker_xp', 'resource_catalyst_xp', 'community_xp', 'tech_commons_xp',
    'trust_xp_granted_this_month', 'trust_xp_month_key',
    -- parts et gouvernance
    'total_shares_a', 'total_shares_b', 'governance_weight', 'is_cooperative_member',
    -- plan, quotas, paiements
    'current_plan_code', 'agent_interactions_this_month', 'agent_interactions_reset_at',
    'stripe_account_id', 'stripe_connect_account_id', 'stripe_connect_onboarded', 'stripe_onboarding_complete'
  ];
  v_body text;
BEGIN
  SELECT string_agg(format('    NEW.%1$I := OLD.%1$I;', c.column_name), E'\n' ORDER BY array_position(v_fields, c.column_name::text))
  INTO v_body
  FROM information_schema.columns c
  WHERE c.table_schema = 'public' AND c.table_name = 'profiles' AND c.column_name = ANY(v_fields);

  EXECUTE format($f$
CREATE OR REPLACE FUNCTION public.protect_profile_sensitive_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO 'public'
AS $body$
BEGIN
  -- Écriture directe d'un compte (navigateur, PostgREST) : les soldes ne bougent pas.
  -- Une fonction de la base (SECURITY DEFINER) ou le serveur écrit sous un autre rôle.
  IF current_user IN ('anon', 'authenticated') THEN
%s
  END IF;
  RETURN NEW;
END;
$body$;
$f$, v_body);
END $$;

DROP TRIGGER IF EXISTS protect_profile_sensitive_fields_trigger ON public.profiles;
CREATE TRIGGER protect_profile_sensitive_fields_trigger
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_sensitive_fields();

-- Identifiants Stripe : plus lisibles par les comptes ni les visiteurs.
DO $$
DECLARE c text;
BEGIN
  FOREACH c IN ARRAY ARRAY['stripe_account_id', 'stripe_connect_account_id'] LOOP
    IF EXISTS (SELECT 1 FROM information_schema.columns
               WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = c) THEN
      EXECUTE format('REVOKE SELECT (%I) ON public.profiles FROM PUBLIC, anon, authenticated', c);
    END IF;
  END LOOP;
END $$;
