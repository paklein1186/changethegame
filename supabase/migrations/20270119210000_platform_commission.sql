-- Commission de la plateforme calculée par le serveur (prérequis de la note « Modèle de paiement »).
--
-- booking-checkout, course-checkout et event-checkout écrivaient 10 % en dur (Math.round(centimes × 0,10)) ; le
-- barème commission_rules (20260211003603) et les remises de plan (subscription_plans.commission_discount_percentage)
-- ne servaient qu'à l'estimateur affiché, qui annonçait donc autre chose que ce qui était prélevé.
--
-- AUCUN PRIX NE CHANGE avec cette migration : PA n'a pas encore choisi le barème (par palier ou par tranches), ni la
-- remise sociétaire (cumulée ou meilleure des deux), ni qui y a droit. Le réglage part en mode « flat » à 10 %, sans
-- remise de plan ni remise sociétaire, ce qui redonne exactement la commission d'avant, au centime près (arrondi au
-- plus proche, la moitié vers le haut, comme Math.round sur des centimes positifs).
--
-- 1. platform_commission_settings : une seule ligne, lue par les admins plateforme, modifiée seulement par les
--    superadmins via set_platform_commission_settings (aucune règle d'écriture : le navigateur d'un membre n'y touche
--    jamais).
-- 2. platform_commission_compute : le calcul seul, à partir de réglages donnés (serveur uniquement).
--    - flat : tout le montant à flat_percent ;
--    - palier : tout le montant au taux du palier où il tombe (commission_rules actives) ;
--    - tranches : chaque tranche à son taux, comme l'impôt ;
--    - les remises (plan, sociétaire) s'appliquent au taux : cumul = (1 − plan) × (1 − sociétaire), best = la plus
--      forte des deux ; le plancher (floor_percent) s'applique après les remises, sans jamais dépasser le taux de
--      base (un plancher ne relève pas une commission, il borne seulement les remises).
-- 3. is_cooperative_member(uuid) : vrai si la personne détient elle-même une part (A, B ou C) non remboursée,
--    agréée ou non, hors parts d'une organisation. Un booléen seulement, jamais le nombre de parts ni le montant.
-- 4. platform_commission(vendeur, montant en centimes, devise) : réglages enregistrés + plan actif du vendeur + statut
--    sociétaire ; exécutable par service_role seulement (les fonctions de paiement).
--    my_platform_commission(montant, devise) : la même chose pour l'appelant connecté, et pour lui seul.
--    simulate_platform_commission(...) : le simulateur des admins (réglages enregistrés ou brouillon).
-- 5. commission_rules : écrite par les superadmins seulement (il n'y avait aucune règle d'écriture, l'écran admin
--    échouait sans le dire) ; la remise de commission d'une formule, par set_plan_commission_discount (superadmins).
-- 6. platform_fee_cents / platform_fee_rate sur bookings, course_purchases et guild_event_attendees : la commission
--    retenue au paiement, écrite par les fonctions de paiement (clé de service) seulement ; une écriture d'un compte
--    connecté sur ces deux colonnes est ignorée (guard_platform_fee_columns, sans toucher aux gardes des réservations).
--
-- Retour arrière : supabase/rollbacks/20270119210000_platform_commission.sql.
-- Test : supabase/tests/platform_commission.sql.

-- ─── 1. Réglage ──────────────────────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.platform_commission_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  commission_mode text NOT NULL DEFAULT 'flat' CHECK (commission_mode IN ('flat', 'palier', 'tranches')),
  flat_percent numeric(7,4) NOT NULL DEFAULT 10 CHECK (flat_percent >= 0 AND flat_percent <= 100),
  apply_plan_discount boolean NOT NULL DEFAULT false,
  member_discount_percent numeric(7,4) NOT NULL DEFAULT 0 CHECK (member_discount_percent >= 0 AND member_discount_percent <= 100),
  discount_stacking text NOT NULL DEFAULT 'cumul' CHECK (discount_stacking IN ('cumul', 'best')),
  floor_percent numeric(7,4) NOT NULL DEFAULT 1 CHECK (floor_percent >= 0 AND floor_percent <= 100),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

INSERT INTO public.platform_commission_settings (id) VALUES (true) ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.platform_commission_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.platform_commission_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.platform_commission_settings TO authenticated;
GRANT ALL ON TABLE public.platform_commission_settings TO service_role;

DROP POLICY IF EXISTS platform_commission_settings_admin_read ON public.platform_commission_settings;
CREATE POLICY platform_commission_settings_admin_read ON public.platform_commission_settings
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'superadmin'));

COMMENT ON TABLE public.platform_commission_settings IS
  'Réglage unique de la commission de la plateforme (une ligne). Lu par les admins, modifié par les superadmins via set_platform_commission_settings ; lu par platform_commission au paiement.';

-- ─── 2. Le calcul ────────────────────────────────────────────────────────────────────────────────────────────
-- Montants en centimes, calcul exact en numeric, arrondi une seule fois à la fin.
CREATE OR REPLACE FUNCTION public.platform_commission_compute(
  p_amount_cents bigint,
  p_mode text,
  p_flat_percent numeric,
  p_floor_percent numeric,
  p_plan_discount_percent numeric,
  p_member_discount_percent numeric,
  p_stacking text
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_amount numeric := greatest(coalesce(p_amount_cents, 0), 0);
  v_mode text := coalesce(p_mode, 'flat');
  v_flat numeric := least(greatest(coalesce(p_flat_percent, 10), 0), 100);
  v_floor numeric := least(greatest(coalesce(p_floor_percent, 0), 0), 100);
  v_plan numeric := least(greatest(coalesce(p_plan_discount_percent, 0), 0), 100);
  v_member numeric := least(greatest(coalesce(p_member_discount_percent, 0), 0), 100);
  v_stacking text := coalesce(p_stacking, 'cumul');
  v_base numeric := 0;          -- commission avant remises, en centimes, exacte
  v_base_rate numeric;
  v_tier jsonb := NULL;
  v_tranches jsonb := '[]'::jsonb;
  v_rule record;
  v_lo numeric;
  v_hi numeric;
  v_part numeric;
  v_top numeric := 0;
  v_last_pct numeric := NULL;
  v_open boolean := false;
  v_mult numeric;
  v_discounted numeric;
  v_floor_cents numeric;
  v_final numeric;
  v_fee bigint;
BEGIN
  IF v_mode NOT IN ('flat', 'palier', 'tranches') THEN
    RAISE EXCEPTION 'Mode de commission inconnu : %', v_mode USING ERRCODE = '22023';
  END IF;
  IF v_stacking NOT IN ('cumul', 'best') THEN
    RAISE EXCEPTION 'Cumul des remises inconnu : %', v_stacking USING ERRCODE = '22023';
  END IF;

  -- Sans palier actif, le barème retombe sur le taux unique.
  IF v_mode IN ('palier', 'tranches') AND NOT EXISTS (SELECT 1 FROM public.commission_rules WHERE is_active) THEN
    v_mode := 'flat';
  END IF;

  IF v_mode = 'flat' THEN
    v_base := v_amount * v_flat / 100;
    v_base_rate := v_flat;
  ELSIF v_mode = 'palier' THEN
    SELECT r.min_amount, r.max_amount, r.commission_percentage INTO v_rule
    FROM public.commission_rules r
    WHERE r.is_active AND v_amount >= r.min_amount::numeric * 100
      AND (r.max_amount IS NULL OR v_amount < r.max_amount::numeric * 100)
    ORDER BY r.sort_order, r.min_amount
    LIMIT 1;
    IF NOT FOUND THEN
      -- Au-delà de tous les paliers (ou dans un trou du barème) : le dernier palier, comme l'estimateur d'avant.
      SELECT r.min_amount, r.max_amount, r.commission_percentage INTO v_rule
      FROM public.commission_rules r WHERE r.is_active
      ORDER BY r.sort_order DESC, r.min_amount DESC LIMIT 1;
    END IF;
    v_base_rate := v_rule.commission_percentage;
    v_base := v_amount * v_base_rate / 100;
    v_tier := jsonb_build_object('min_amount', v_rule.min_amount, 'max_amount', v_rule.max_amount,
                                 'rate', v_rule.commission_percentage);
  ELSE
    FOR v_rule IN
      SELECT r.min_amount, r.max_amount, r.commission_percentage
      FROM public.commission_rules r WHERE r.is_active
      ORDER BY r.min_amount, r.sort_order
    LOOP
      v_lo := v_rule.min_amount::numeric * 100;
      v_hi := CASE WHEN v_rule.max_amount IS NULL THEN NULL ELSE v_rule.max_amount::numeric * 100 END;
      v_part := greatest(0, coalesce(least(v_amount, v_hi), v_amount) - v_lo);
      v_base := v_base + v_part * v_rule.commission_percentage / 100;
      IF v_part > 0 THEN
        v_tranches := v_tranches || jsonb_build_object(
          'min_amount', v_rule.min_amount, 'max_amount', v_rule.max_amount, 'rate', v_rule.commission_percentage,
          'part_cents', v_part, 'commission_cents', round(v_part * v_rule.commission_percentage / 100, 4));
      END IF;
      IF v_hi IS NULL THEN v_open := true; ELSE v_top := greatest(v_top, v_hi); END IF;
      v_last_pct := v_rule.commission_percentage;
    END LOOP;
    -- Barème sans tranche ouverte : ce qui dépasse la dernière tranche suit son taux.
    IF NOT v_open AND v_amount > v_top THEN
      v_part := v_amount - v_top;
      v_base := v_base + v_part * v_last_pct / 100;
      v_tranches := v_tranches || jsonb_build_object(
        'min_amount', v_top / 100, 'max_amount', NULL, 'rate', v_last_pct,
        'part_cents', v_part, 'commission_cents', round(v_part * v_last_pct / 100, 4));
    END IF;
    v_base_rate := CASE WHEN v_amount > 0 THEN v_base * 100 / v_amount ELSE v_last_pct END;
  END IF;

  v_mult := CASE WHEN v_stacking = 'best' THEN 1 - greatest(v_plan, v_member) / 100
                 ELSE (1 - v_plan / 100) * (1 - v_member / 100) END;
  v_discounted := v_base * v_mult;
  v_floor_cents := least(v_amount * v_floor / 100, v_base);
  v_final := greatest(v_discounted, v_floor_cents);
  v_fee := round(v_final)::bigint;

  RETURN jsonb_build_object(
    'rate', CASE WHEN v_amount > 0 THEN round(v_final * 100 / v_amount, 4) ELSE round(v_base_rate * v_mult, 4) END,
    'fee_cents', v_fee,
    'details', jsonb_build_object(
      'mode', v_mode,
      'amount_cents', v_amount,
      'base_rate', round(coalesce(v_base_rate, 0), 4),
      'base_fee_cents', round(v_base, 4),
      'tier', v_tier,
      'tranches', CASE WHEN v_mode = 'tranches' THEN v_tranches ELSE NULL END,
      'plan_discount_percent', v_plan,
      'member_discount_percent', v_member,
      'discount_stacking', v_stacking,
      'floor_percent', v_floor,
      'floor_applied', v_floor_cents > v_discounted
    )
  );
END $$;
REVOKE ALL ON FUNCTION public.platform_commission_compute(bigint, text, numeric, numeric, numeric, numeric, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.platform_commission_compute(bigint, text, numeric, numeric, numeric, numeric, text) TO service_role;

COMMENT ON FUNCTION public.platform_commission_compute(bigint, text, numeric, numeric, numeric, numeric, text) IS
  'Calcul de la commission à partir de réglages donnés : flat, palier (tout le montant au taux de son palier) ou tranches (chaque tranche à son taux) ; remises au taux, plancher après remises, arrondi au centime à la fin.';

-- ─── 3. Sociétaire ───────────────────────────────────────────────────────────────────────────────────────────
-- Registre : shareholdings (écrit à l'achat payé par stripe-webhook ou par un admin plateforme ; remboursée =
-- refunded_at). Une part détenue au nom d'une organisation (company_id) fait de l'organisation la sociétaire, pas
-- de la personne qui l'a achetée.
CREATE OR REPLACE FUNCTION public.is_cooperative_member(p_user uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p_user IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.shareholdings sh
    WHERE sh.user_id = p_user AND sh.company_id IS NULL AND sh.refunded_at IS NULL AND sh.number_of_shares > 0
  )
$$;
REVOKE ALL ON FUNCTION public.is_cooperative_member(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_cooperative_member(uuid) TO service_role;

COMMENT ON FUNCTION public.is_cooperative_member(uuid) IS
  'Vrai si la personne détient elle-même une part A, B ou C non remboursée (agréée ou non, hors parts d''une organisation). Un booléen seulement ; serveur uniquement.';

-- ─── 4. Commission d'un paiement ─────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.platform_commission(p_seller uuid, p_amount_cents bigint, p_currency text DEFAULT 'EUR')
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  s public.platform_commission_settings%ROWTYPE;
  v_plan numeric := 0;
  v_is_member boolean := false;
  v_member numeric := 0;
  v_out jsonb;
BEGIN
  SELECT * INTO s FROM public.platform_commission_settings WHERE id;
  IF NOT FOUND THEN
    s.commission_mode := 'flat'; s.flat_percent := 10; s.apply_plan_discount := false;
    s.member_discount_percent := 0; s.discount_stacking := 'cumul'; s.floor_percent := 1;
  END IF;

  IF s.apply_plan_discount AND p_seller IS NOT NULL THEN
    SELECT coalesce(sp.commission_discount_percentage, 0) INTO v_plan
    FROM public.user_subscriptions us
    JOIN public.subscription_plans sp ON sp.id = us.plan_id
    WHERE us.user_id = p_seller AND us.is_current AND us.status = 'ACTIVE'
    LIMIT 1;
    v_plan := coalesce(v_plan, 0);
  END IF;

  IF s.member_discount_percent > 0 AND p_seller IS NOT NULL THEN
    v_is_member := public.is_cooperative_member(p_seller);
    IF v_is_member THEN v_member := s.member_discount_percent; END IF;
  END IF;

  v_out := public.platform_commission_compute(p_amount_cents, s.commission_mode, s.flat_percent, s.floor_percent,
                                              v_plan, v_member, s.discount_stacking);
  RETURN jsonb_set(v_out, '{details,currency}', to_jsonb(upper(coalesce(p_currency, 'EUR'))));
END $$;
REVOKE ALL ON FUNCTION public.platform_commission(uuid, bigint, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.platform_commission(uuid, bigint, text) TO service_role;

COMMENT ON FUNCTION public.platform_commission(uuid, bigint, text) IS
  'Commission de la plateforme sur un paiement à un vendeur (centimes) selon platform_commission_settings, son plan actif et son statut de sociétaire. Seul calcul appliqué au paiement ; service_role seulement.';

-- L'estimation de l'appelant connecté : son propre calcul, jamais celui d'un autre.
CREATE OR REPLACE FUNCTION public.my_platform_commission(p_amount_cents bigint, p_currency text DEFAULT 'EUR')
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Connexion requise' USING ERRCODE = '42501';
  END IF;
  RETURN public.platform_commission(auth.uid(), p_amount_cents, p_currency);
END $$;
REVOKE ALL ON FUNCTION public.my_platform_commission(bigint, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_platform_commission(bigint, text) TO authenticated, service_role;

COMMENT ON FUNCTION public.my_platform_commission(bigint, text) IS
  'Estimation de la commission pour l''appelant connecté vendeur (même calcul que platform_commission), sans paramètre de personne.';

-- Le simulateur des admins : réglages enregistrés, ou un brouillon (clés de platform_commission_settings) par-dessus.
CREATE OR REPLACE FUNCTION public.simulate_platform_commission(
  p_amount_cents bigint,
  p_plan_discount_percent numeric DEFAULT 0,
  p_is_member boolean DEFAULT false,
  p_settings jsonb DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  s public.platform_commission_settings%ROWTYPE;
  v_draft jsonb := coalesce(p_settings, '{}'::jsonb);
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'superadmin')) THEN
    RAISE EXCEPTION 'Réservé aux admins de la plateforme' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO s FROM public.platform_commission_settings WHERE id;
  IF NOT FOUND THEN
    s.commission_mode := 'flat'; s.flat_percent := 10; s.apply_plan_discount := false;
    s.member_discount_percent := 0; s.discount_stacking := 'cumul'; s.floor_percent := 1;
  END IF;
  IF v_draft ? 'commission_mode' THEN s.commission_mode := v_draft->>'commission_mode'; END IF;
  IF v_draft ? 'flat_percent' THEN s.flat_percent := (v_draft->>'flat_percent')::numeric; END IF;
  IF v_draft ? 'apply_plan_discount' THEN s.apply_plan_discount := (v_draft->>'apply_plan_discount')::boolean; END IF;
  IF v_draft ? 'member_discount_percent' THEN s.member_discount_percent := (v_draft->>'member_discount_percent')::numeric; END IF;
  IF v_draft ? 'discount_stacking' THEN s.discount_stacking := v_draft->>'discount_stacking'; END IF;
  IF v_draft ? 'floor_percent' THEN s.floor_percent := (v_draft->>'floor_percent')::numeric; END IF;

  RETURN public.platform_commission_compute(
    p_amount_cents, s.commission_mode, s.flat_percent, s.floor_percent,
    CASE WHEN s.apply_plan_discount THEN coalesce(p_plan_discount_percent, 0) ELSE 0 END,
    CASE WHEN coalesce(p_is_member, false) THEN s.member_discount_percent ELSE 0 END,
    s.discount_stacking);
END $$;
REVOKE ALL ON FUNCTION public.simulate_platform_commission(bigint, numeric, boolean, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.simulate_platform_commission(bigint, numeric, boolean, jsonb) TO authenticated, service_role;

-- Modification du réglage : superadmins seulement, valeurs vérifiées par les contraintes de la table.
CREATE OR REPLACE FUNCTION public.set_platform_commission_settings(
  p_commission_mode text,
  p_flat_percent numeric,
  p_apply_plan_discount boolean,
  p_member_discount_percent numeric,
  p_discount_stacking text,
  p_floor_percent numeric
) RETURNS public.platform_commission_settings
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_row public.platform_commission_settings%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'superadmin') THEN
    RAISE EXCEPTION 'Seul un superadmin modifie la commission de la plateforme' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.platform_commission_settings AS t
    (id, commission_mode, flat_percent, apply_plan_discount, member_discount_percent, discount_stacking, floor_percent,
     updated_at, updated_by)
  VALUES (true, p_commission_mode, p_flat_percent, p_apply_plan_discount, p_member_discount_percent, p_discount_stacking,
          p_floor_percent, now(), auth.uid())
  ON CONFLICT (id) DO UPDATE SET
    commission_mode = EXCLUDED.commission_mode,
    flat_percent = EXCLUDED.flat_percent,
    apply_plan_discount = EXCLUDED.apply_plan_discount,
    member_discount_percent = EXCLUDED.member_discount_percent,
    discount_stacking = EXCLUDED.discount_stacking,
    floor_percent = EXCLUDED.floor_percent,
    updated_at = now(),
    updated_by = auth.uid()
  RETURNING t.* INTO v_row;
  RETURN v_row;
END $$;
REVOKE ALL ON FUNCTION public.set_platform_commission_settings(text, numeric, boolean, numeric, text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_platform_commission_settings(text, numeric, boolean, numeric, text, numeric) TO authenticated, service_role;

-- ─── 5. Barème : superadmins seulement ───────────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS commission_rules_superadmin_insert ON public.commission_rules;
DROP POLICY IF EXISTS commission_rules_superadmin_update ON public.commission_rules;
DROP POLICY IF EXISTS commission_rules_superadmin_delete ON public.commission_rules;
CREATE POLICY commission_rules_superadmin_insert ON public.commission_rules
  FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'superadmin'));
CREATE POLICY commission_rules_superadmin_update ON public.commission_rules
  FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'superadmin')) WITH CHECK (public.has_role(auth.uid(), 'superadmin'));
CREATE POLICY commission_rules_superadmin_delete ON public.commission_rules
  FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'superadmin'));

-- Remise de commission d'une formule : subscription_plans n'a aucune règle d'écriture (l'écran admin échouait sans
-- le dire) ; seule cette colonne devient modifiable, par un superadmin, sans ouvrir le reste de la formule (prix…).
CREATE OR REPLACE FUNCTION public.set_plan_commission_discount(p_plan_id uuid, p_percent numeric)
RETURNS numeric
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_out numeric;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'superadmin') THEN
    RAISE EXCEPTION 'Seul un superadmin modifie la remise de commission d''une formule' USING ERRCODE = '42501';
  END IF;
  IF p_percent IS NULL OR p_percent < 0 OR p_percent > 100 THEN
    RAISE EXCEPTION 'Remise hors de 0 à 100 : %', p_percent USING ERRCODE = '22023';
  END IF;
  UPDATE public.subscription_plans SET commission_discount_percentage = p_percent WHERE id = p_plan_id
  RETURNING commission_discount_percentage INTO v_out;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Formule introuvable' USING ERRCODE = 'P0002';
  END IF;
  RETURN v_out;
END $$;
REVOKE ALL ON FUNCTION public.set_plan_commission_discount(uuid, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_plan_commission_discount(uuid, numeric) TO authenticated, service_role;

-- ─── 6. Commission retenue sur la ligne payée ────────────────────────────────────────────────────────────────
ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS platform_fee_cents bigint,
  ADD COLUMN IF NOT EXISTS platform_fee_rate numeric(7,4);
ALTER TABLE public.course_purchases
  ADD COLUMN IF NOT EXISTS platform_fee_cents bigint,
  ADD COLUMN IF NOT EXISTS platform_fee_rate numeric(7,4);
ALTER TABLE public.guild_event_attendees
  ADD COLUMN IF NOT EXISTS platform_fee_cents bigint,
  ADD COLUMN IF NOT EXISTS platform_fee_rate numeric(7,4);

COMMENT ON COLUMN public.bookings.platform_fee_cents IS
  'Commission de la plateforme retenue au paiement (centimes, application_fee_amount), écrite par booking-checkout ; vide sans compte Stripe Connect du vendeur.';
COMMENT ON COLUMN public.course_purchases.platform_fee_cents IS
  'Commission de la plateforme retenue au paiement (centimes), écrite par course-checkout ; vide sans compte Stripe Connect.';
COMMENT ON COLUMN public.guild_event_attendees.platform_fee_cents IS
  'Commission de la plateforme retenue au paiement (centimes), écrite par event-checkout ; vide sans compte Stripe Connect.';

-- Seules les écritures sans compte connecté (clé de service) posent ces colonnes ; un compte connecté, même admin,
-- ne les change pas (sa valeur est ignorée, le reste de l'écriture passe).
CREATE OR REPLACE FUNCTION public.guard_platform_fee_columns()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.platform_fee_cents := NULL;
    NEW.platform_fee_rate := NULL;
  ELSE
    NEW.platform_fee_cents := OLD.platform_fee_cents;
    NEW.platform_fee_rate := OLD.platform_fee_rate;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_platform_fee_columns() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_platform_fee ON public.bookings;
CREATE TRIGGER trg_guard_platform_fee BEFORE INSERT OR UPDATE ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.guard_platform_fee_columns();
DROP TRIGGER IF EXISTS trg_guard_platform_fee ON public.course_purchases;
CREATE TRIGGER trg_guard_platform_fee BEFORE INSERT OR UPDATE ON public.course_purchases
  FOR EACH ROW EXECUTE FUNCTION public.guard_platform_fee_columns();
DROP TRIGGER IF EXISTS trg_guard_platform_fee ON public.guild_event_attendees;
CREATE TRIGGER trg_guard_platform_fee BEFORE INSERT OR UPDATE ON public.guild_event_attendees
  FOR EACH ROW EXECUTE FUNCTION public.guard_platform_fee_columns();
