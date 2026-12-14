-- Annule 20270118160000_one_vote_per_member.sql : profiles.governance_weight redevient la somme logarithmique de
-- 20260211113624 (ln(1 + parts A) + 0,2 × ln(1 + parts B), toutes les parts, recalculée seulement à l'achat),
-- cooperative_vote_weight et protect_profile_sensitive_fields reprennent leur corps d'avant, les formules
-- reviennent dans cooperative_settings. Poids, totaux de parts et qualité de sociétaire sont recalculés selon
-- l'ancienne formule.
DROP TRIGGER IF EXISTS recalculate_governance_weight_designation ON public.cooperative_designations;
DROP FUNCTION IF EXISTS public.recalculate_governance_weight_designation();

-- Déclencheur d'origine : à l'insertion seulement.
CREATE OR REPLACE FUNCTION public.recalculate_governance_weight()
RETURNS TRIGGER AS $$
DECLARE
  shares_a INTEGER;
  shares_b INTEGER;
  weight NUMERIC;
BEGIN
  SELECT COALESCE(SUM(number_of_shares) FILTER (WHERE share_class = 'A'), 0),
         COALESCE(SUM(number_of_shares) FILTER (WHERE share_class = 'B'), 0)
  INTO shares_a, shares_b
  FROM public.shareholdings
  WHERE user_id = NEW.user_id;

  weight := ln(1.0 + shares_a) + ln(1.0 + shares_b) * 0.2;

  UPDATE public.profiles
  SET total_shares_a = shares_a,
      total_shares_b = shares_b,
      governance_weight = weight,
      is_cooperative_member = (shares_a + shares_b) > 0
  WHERE user_id = NEW.user_id;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
GRANT EXECUTE ON FUNCTION public.recalculate_governance_weight() TO PUBLIC;

DROP TRIGGER IF EXISTS trigger_recalculate_governance_weight ON public.shareholdings;
CREATE TRIGGER trigger_recalculate_governance_weight
AFTER INSERT ON public.shareholdings
FOR EACH ROW
EXECUTE FUNCTION public.recalculate_governance_weight();

-- cooperative_vote_weight tel qu'en 20270117200000.
CREATE OR REPLACE FUNCTION public.cooperative_vote_weight(p_user uuid)
RETURNS integer LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND auth.uid() IS DISTINCT FROM p_user
     AND NOT public.has_role(auth.uid(), 'admin') AND NOT public.has_role(auth.uid(), 'superadmin') THEN
    RAISE EXCEPTION 'Only the person or a platform admin reads a vote weight' USING ERRCODE = '42501';
  END IF;
  RETURN greatest(
    public.college_holder_votes(p_user, NULL),
    coalesce((SELECT max(public.college_holder_votes(NULL, d.company_id))
              FROM public.cooperative_designations d WHERE d.designated_user_id = p_user), 0));
END $$;
REVOKE ALL ON FUNCTION public.cooperative_vote_weight(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cooperative_vote_weight(uuid) TO authenticated, service_role;

DROP FUNCTION IF EXISTS public.refresh_governance_weight(uuid);
DROP FUNCTION IF EXISTS public.governance_weight_of(uuid);

-- protect_profile_sensitive_fields tel qu'en 20260223165859.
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
    NEW.total_shares_a := OLD.total_shares_a;
    NEW.total_shares_b := OLD.total_shares_b;
    NEW.governance_weight := OLD.governance_weight;
    NEW.is_cooperative_member := OLD.is_cooperative_member;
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

INSERT INTO public.cooperative_settings (key, value) VALUES
  ('weight_formula_a', '{"formula": "log(1 + n)"}'),
  ('weight_formula_b', '{"formula": "log(1 + n) * 0.2"}')
ON CONFLICT (key) DO NOTHING;

COMMENT ON COLUMN public.profiles.governance_weight IS NULL;

-- Poids, totaux et qualité de sociétaire selon l'ancienne formule (toutes les parts A et B, remboursées comprises ;
-- une part C seule ne faisait pas un·e sociétaire), pour toute personne qui détient une part ou était comptée.
UPDATE public.profiles p
SET governance_weight = ln(1.0 + s.a) + ln(1.0 + s.b) * 0.2,
    total_shares_a = s.a,
    total_shares_b = s.b,
    is_cooperative_member = (s.a + s.b) > 0
FROM (
  SELECT pr.user_id,
         coalesce(sum(sh.number_of_shares) FILTER (WHERE sh.share_class = 'A'), 0) AS a,
         coalesce(sum(sh.number_of_shares) FILTER (WHERE sh.share_class = 'B'), 0) AS b
  FROM public.profiles pr
  LEFT JOIN public.shareholdings sh ON sh.user_id = pr.user_id
  WHERE pr.governance_weight <> 0 OR pr.is_cooperative_member OR sh.user_id IS NOT NULL
  GROUP BY pr.user_id
) s
WHERE p.user_id = s.user_id;
