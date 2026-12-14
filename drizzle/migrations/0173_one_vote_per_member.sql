-- Une voix par personne en assemblée générale (décisions PA, 2026-12-14).
--
-- profiles.governance_weight était calculé à l'achat d'une part par recalculate_governance_weight (20260211113624) :
-- ln(1 + parts A) + 0,2 × ln(1 + parts B), une somme logarithmique de toutes les parts, agréées ou non, recalculée
-- seulement à l'insertion. Il devient la voix de la personne, la même que cooperative_vote_weight (20270117200000) :
--   - la classe agréée la plus haute, jamais une somme : A = 3, C = 2, B = 1 ;
--   - une personne sans part agréée (ou dont les parts sont remboursées) n'a pas de voix : 0 ;
--   - comptent ses propres parts (sans organisation) et celles des organisations qui l'ont désignée ;
--   - ni l'XP, ni le niveau, ni le nombre de parts n'y entrent.
--
-- Le poids suit désormais l'agrément, le remboursement, la suppression d'une part et la désignation par une
-- organisation, plus seulement l'achat.
--
-- Sociétaires (liste publique de /shares, is_cooperative_member) : toute personne qui détient une part A, B ou C non
-- remboursée, agréée ou non. Avant, seules A et B comptaient (une personne qui n'avait qu'une part C n'était pas
-- sociétaire) et une part remboursée comptait encore. total_shares_a et total_shares_b ne comptent plus les parts
-- remboursées.
--
-- protect_profile_sensitive_fields empêche une personne de modifier ses propres colonnes de parts. Quand elle
-- déclenche elle-même le recalcul (un admin d'organisation qui se désigne pour siéger), le recalcul est refusé de
-- la même façon : il passe donc par un réglage local à la transaction, que seule refresh_governance_weight pose,
-- et que les comptes ne peuvent pas poser (PostgREST n'exécute pas de SET).
--
-- Retour arrière : supabase/rollbacks/20270118160000_one_vote_per_member.sql.

-- ─── 1. La voix d'une personne ────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.governance_weight_of(p_user uuid)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN p_user IS NULL THEN 0 ELSE greatest(
    public.college_holder_votes(p_user, NULL),
    coalesce((SELECT max(public.college_holder_votes(NULL, d.company_id))
              FROM public.cooperative_designations d WHERE d.designated_user_id = p_user), 0)) END
$$;
REVOKE ALL ON FUNCTION public.governance_weight_of(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.governance_weight_of(uuid) TO service_role;

COMMENT ON FUNCTION public.governance_weight_of(uuid) IS
  'Voix en assemblée générale : classe agréée la plus haute (A 3, C 2, B 1), parts propres ou d''une organisation qui a désigné la personne ; 0 sans part agréée. Jamais une somme.';

-- Même lecture qu'avant (la personne, un admin plateforme ou le serveur), même résultat, une seule règle.
CREATE OR REPLACE FUNCTION public.cooperative_vote_weight(p_user uuid)
RETURNS integer LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND auth.uid() IS DISTINCT FROM p_user
     AND NOT public.has_role(auth.uid(), 'admin') AND NOT public.has_role(auth.uid(), 'superadmin') THEN
    RAISE EXCEPTION 'Only the person or a platform admin reads a vote weight' USING ERRCODE = '42501';
  END IF;
  RETURN public.governance_weight_of(p_user);
END $$;
REVOKE ALL ON FUNCTION public.cooperative_vote_weight(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cooperative_vote_weight(uuid) TO authenticated, service_role;

-- ─── 2. Recalcul d'un profil ──────────────────────────────────────────────────────────────────────────────────
-- Totaux et qualité de sociétaire : parts non remboursées (agréées ou non) de la personne, A, B et C ; voix selon
-- governance_weight_of (agréées seulement).
CREATE OR REPLACE FUNCTION public.refresh_governance_weight(p_user uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_a integer;
  v_b integer;
  v_c integer;
  v_member boolean;
  v_weight integer;
BEGIN
  IF p_user IS NULL THEN RETURN; END IF;

  SELECT coalesce(sum(number_of_shares) FILTER (WHERE share_class = 'A'), 0),
         coalesce(sum(number_of_shares) FILTER (WHERE share_class = 'B'), 0),
         coalesce(sum(number_of_shares) FILTER (WHERE share_class = 'C'), 0)
  INTO v_a, v_b, v_c
  FROM public.shareholdings
  WHERE user_id = p_user AND refunded_at IS NULL;
  v_member := (v_a + v_b + v_c) > 0;

  v_weight := public.governance_weight_of(p_user);

  PERFORM set_config('ctg.governance_weight_sync', 'on', true);
  UPDATE public.profiles
  SET total_shares_a = v_a,
      total_shares_b = v_b,
      governance_weight = v_weight,
      is_cooperative_member = v_member
  WHERE user_id = p_user
    AND (total_shares_a IS DISTINCT FROM v_a OR total_shares_b IS DISTINCT FROM v_b
         OR governance_weight IS DISTINCT FROM v_weight::numeric
         OR is_cooperative_member IS DISTINCT FROM v_member);
  PERFORM set_config('ctg.governance_weight_sync', 'off', true);
END $$;
REVOKE ALL ON FUNCTION public.refresh_governance_weight(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refresh_governance_weight(uuid) TO service_role;

-- ─── 3. Déclencheurs : parts et désignations ─────────────────────────────────────────────────────────────────
-- Toute écriture sur une part recalcule la personne qui la détient et la personne désignée par son organisation,
-- avant et après le changement (une part peut changer de personne ou d'organisation).
CREATE OR REPLACE FUNCTION public.recalculate_governance_weight()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_user uuid;
  v_old_user boolean := false;
  v_old_company boolean := false;
BEGIN
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    PERFORM public.refresh_governance_weight(NEW.user_id);
    IF NEW.company_id IS NOT NULL THEN
      FOR v_user IN SELECT d.designated_user_id FROM public.cooperative_designations d WHERE d.company_id = NEW.company_id
      LOOP
        PERFORM public.refresh_governance_weight(v_user);
      END LOOP;
    END IF;
  END IF;

  -- L'ancienne personne et l'ancienne organisation, si la part les a quittées (NEW n'est lu qu'en UPDATE).
  IF TG_OP = 'DELETE' THEN
    v_old_user := true;
    v_old_company := OLD.company_id IS NOT NULL;
  ELSIF TG_OP = 'UPDATE' THEN
    v_old_user := OLD.user_id IS DISTINCT FROM NEW.user_id;
    v_old_company := OLD.company_id IS NOT NULL AND OLD.company_id IS DISTINCT FROM NEW.company_id;
  END IF;
  IF v_old_user THEN
    PERFORM public.refresh_governance_weight(OLD.user_id);
  END IF;
  IF v_old_company THEN
    FOR v_user IN SELECT d.designated_user_id FROM public.cooperative_designations d WHERE d.company_id = OLD.company_id
    LOOP
      PERFORM public.refresh_governance_weight(v_user);
    END LOOP;
  END IF;

  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.recalculate_governance_weight() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trigger_recalculate_governance_weight ON public.shareholdings;
CREATE TRIGGER trigger_recalculate_governance_weight
  AFTER INSERT OR UPDATE OR DELETE ON public.shareholdings
  FOR EACH ROW EXECUTE FUNCTION public.recalculate_governance_weight();

-- Une organisation désigne, remplace ou retire la personne qui siège pour elle : les deux personnes sont recalculées.
CREATE OR REPLACE FUNCTION public.recalculate_governance_weight_designation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM public.refresh_governance_weight(NEW.designated_user_id);
  ELSIF TG_OP = 'UPDATE' THEN
    PERFORM public.refresh_governance_weight(NEW.designated_user_id);
    IF OLD.designated_user_id IS DISTINCT FROM NEW.designated_user_id THEN
      PERFORM public.refresh_governance_weight(OLD.designated_user_id);
    END IF;
  ELSE
    PERFORM public.refresh_governance_weight(OLD.designated_user_id);
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.recalculate_governance_weight_designation() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS recalculate_governance_weight_designation ON public.cooperative_designations;
CREATE TRIGGER recalculate_governance_weight_designation
  AFTER INSERT OR UPDATE OR DELETE ON public.cooperative_designations
  FOR EACH ROW EXECUTE FUNCTION public.recalculate_governance_weight_designation();

-- ─── 4. Garde du profil : le recalcul passe, la personne seule non ───────────────────────────────────────────
-- Repris de 20260223165859 ; seules les quatre colonnes de parts laissent passer refresh_governance_weight.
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

-- ─── 5. Les formules logarithmiques ne s'appliquent plus ─────────────────────────────────────────────────────
-- Lisibles par tous et lues par aucun écran ; le retour arrière les remet.
DELETE FROM public.cooperative_settings WHERE key IN ('weight_formula_a', 'weight_formula_b');

-- ─── 6. Profils existants ─────────────────────────────────────────────────────────────────────────────────────
-- Voix, totaux et qualité de sociétaire de toute personne qui a une part, une désignation, un poids ou était
-- comptée sociétaire.
DO $$
DECLARE v_user uuid;
BEGIN
  FOR v_user IN
    SELECT sh.user_id FROM public.shareholdings sh
    UNION SELECT d.designated_user_id FROM public.cooperative_designations d
    UNION SELECT p.user_id FROM public.profiles p
          WHERE p.governance_weight <> 0 OR p.is_cooperative_member OR p.total_shares_a <> 0 OR p.total_shares_b <> 0
  LOOP
    PERFORM public.refresh_governance_weight(v_user);
  END LOOP;
END $$;

COMMENT ON COLUMN public.profiles.governance_weight IS
  'Voix en assemblée générale (A 3, C 2, B 1, 0 sans part agréée), la classe la plus haute, jamais une somme ; écrite par refresh_governance_weight.';
