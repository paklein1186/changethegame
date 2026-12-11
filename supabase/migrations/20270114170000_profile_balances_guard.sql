-- Soldes et comptes Stripe des profils (audit du 14/11, S4).
--
-- 1. Écriture. protect_profile_sensitive_fields ne protégeait ni coins_balance, ni ctg_balance, ni le plan,
--    ni les comptes Stripe : chacun pouvait écrire son propre solde de Coins depuis le navigateur.
--    Ces champs (liste B) sont désormais gardés contre toute écriture directe d'un compte (rôles anon /
--    authenticated) ; une fonction de la base (propriétaire postgres) ou le serveur (service_role) les
--    écrit normalement, ce qu'il faut à la mise en séquestre et au paiement d'agent. La fonction de garde
--    devient SECURITY INVOKER pour voir ce rôle.
--    Les champs déjà protégés (liste A : crédits, XP, parts) gardent la règle d'avant, plus stricte :
--    grant_user_credits et grant_user_xp laissent encore quiconque se créditer lui-même, et seule cette
--    garde les neutralise. À reprendre avec ces deux fonctions.
-- 2. Lecture. Les identifiants de compte Stripe ne sont plus lisibles que par le serveur : seules des
--    fonctions serveur (paiements, Stripe Connect) les lisent, avec la clé de service.
--
-- Les champs protégés sont pris dans la liste ci-dessous parmi les colonnes qui existent vraiment,
-- pour qu'une colonne absente ne fasse pas échouer toutes les mises à jour de profil.

DO $$
DECLARE
  -- A. Déjà protégés avant : on garde exactement la règle d'avant (aucune écriture sur son propre profil,
  --    même par une fonction de la base), parce que grant_user_credits et grant_user_xp acceptent encore
  --    qu'on se crédite soi-même et que seule cette garde les neutralise.
  v_self text[] := ARRAY[
    'credits_balance', 'lifetime_credits_earned', 'lifetime_credits_spent', 'lifetime_credits_faded',
    'demurrage_exempt', 'last_demurrage_at',
    'xp', 'xp_total', 'xp_level', 'xp_recent_12m', 'xp_pending', 'last_xp_recalculated_at', 'contribution_index',
    'stewardship_xp', 'maker_xp', 'resource_catalyst_xp', 'community_xp', 'tech_commons_xp',
    'trust_xp_granted_this_month', 'trust_xp_month_key',
    'total_shares_a', 'total_shares_b', 'governance_weight', 'is_cooperative_member'
  ];
  -- B. Nouveaux : interdits à l'écriture directe d'un compte, permis aux fonctions de la base et au serveur
  --    (mise en séquestre, paiement d'agent, Stripe…).
  v_direct text[] := ARRAY[
    'coins_balance', 'ctg_balance', 'biopoints_balance', 'last_ctg_demurrage_at',
    'current_plan_code', 'agent_interactions_this_month', 'agent_interactions_reset_at',
    'stripe_account_id', 'stripe_connect_account_id', 'stripe_connect_onboarded', 'stripe_onboarding_complete'
  ];
  v_a text;
  v_b text;
BEGIN
  SELECT string_agg(format('    NEW.%1$I := OLD.%1$I;', c.column_name), E'\n' ORDER BY array_position(v_self, c.column_name::text))
  INTO v_a FROM information_schema.columns c
  WHERE c.table_schema = 'public' AND c.table_name = 'profiles' AND c.column_name = ANY(v_self);
  SELECT string_agg(format('    NEW.%1$I := OLD.%1$I;', c.column_name), E'\n' ORDER BY array_position(v_direct, c.column_name::text))
  INTO v_b FROM information_schema.columns c
  WHERE c.table_schema = 'public' AND c.table_name = 'profiles' AND c.column_name = ANY(v_direct);

  EXECUTE format($f$
CREATE OR REPLACE FUNCTION public.protect_profile_sensitive_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO 'public'
AS $body$
BEGIN
  -- A. Son propre profil, quel que soit le chemin (règle d'avant).
  IF auth.uid() IS NOT NULL AND auth.uid() = NEW.user_id THEN
%s
  END IF;
  -- B. Écriture directe d'un compte (navigateur, PostgREST). Une fonction de la base (SECURITY DEFINER)
  --    ou le serveur écrit sous un autre rôle et passe.
  IF current_user IN ('anon', 'authenticated') THEN
%s
  END IF;
  RETURN NEW;
END;
$body$;
$f$, coalesce(v_a, '    NULL;'), coalesce(v_b, '    NULL;'));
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
