-- Étape 2 du chantier adhésions : une formule « Adhésion », avec un type de pack et un nombre de places.
-- Un pack reste une ligne de guild_membership_plans : montants, badges, codes et cumul continuent de marcher.
-- Tous les montants et le nombre de places comprises sont réglés par la guilde, jamais écrits dans le code.
-- Les formules existantes gardent pack_type vide et ne changent pas.

ALTER TABLE public.guild_membership_plans
  ADD COLUMN IF NOT EXISTS pack_type text,
  ADD COLUMN IF NOT EXISTS included_places integer NOT NULL DEFAULT 1;

ALTER TABLE public.guild_membership_plans DROP CONSTRAINT IF EXISTS guild_membership_plans_pack_type_check;
ALTER TABLE public.guild_membership_plans ADD CONSTRAINT guild_membership_plans_pack_type_check
  CHECK (pack_type IS NULL OR pack_type IN ('adherent', 'lieu', 'organisation', 'reseau', 'acteur_public', 'acteur_prive'));

ALTER TABLE public.guild_membership_plans DROP CONSTRAINT IF EXISTS guild_membership_plans_included_places_check;
ALTER TABLE public.guild_membership_plans ADD CONSTRAINT guild_membership_plans_included_places_check
  CHECK (included_places BETWEEN 1 AND 500);

COMMENT ON COLUMN public.guild_membership_plans.pack_type IS 'Type de pack ; vide = formule classique';
COMMENT ON COLUMN public.guild_membership_plans.included_places IS
  'Places comprises dans le montant de base, dont celle de la personne qui paie ; les suivantes coûtent per_extra_person_cents';

-- Une formule qui n'est plus proposée reste lisible par les personnes qui l'ont encore (son nom s'affiche sur leur adhésion).
DROP POLICY IF EXISTS "People read the plans they hold" ON public.guild_membership_plans;
CREATE POLICY "People read the plans they hold" ON public.guild_membership_plans
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.user_guild_plans up
    WHERE up.guild_id = guild_membership_plans.guild_id
      AND up.plan_code = guild_membership_plans.code
      AND up.user_id = (select auth.uid())
  ));

-- ---------------------------------------------------------------------------
-- Bascule complète : chaque formule retirée indique le pack qui la remplace, et les adhésions en cours passent à ce pack.
-- La période payée est gardée jusqu'au bout ; le renouvellement au prix de l'ancienne formule s'arrête
-- (décision du 3/12/2026 : personne n'est débité d'un nouveau montant sans l'avoir choisi).
-- ---------------------------------------------------------------------------
ALTER TABLE public.guild_membership_plans ADD COLUMN IF NOT EXISTS replaced_by_plan_code text;
COMMENT ON COLUMN public.guild_membership_plans.replaced_by_plan_code IS
  'Pack qui remplace cette formule retirée ; sert à convertir les adhésions en cours';

-- Convertit une adhésion (appelée par guild-plan-conversion, une fois l'abonnement Stripe arrêté à l'échéance).
-- L'ancienne ligne reste comme historique, sans abonnement : un événement Stripe ne peut plus la réactiver,
-- et sync_plan_categories met fin aux badges que seule l'ancienne formule donnait.
CREATE OR REPLACE FUNCTION public.convert_guild_plan_row(_row_id uuid, _stop_renewal boolean)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  o user_guild_plans%ROWTYPE;
  e user_guild_plans%ROWTYPE;
  v_new text; v_label text; v_guild text; v_end timestamptz; v_old_end timestamptz; v_take boolean := true;
BEGIN
  SELECT * INTO o FROM user_guild_plans WHERE id = _row_id FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  v_end := coalesce(o.current_period_end, o.membership_expires_at);
  IF NOT public.guild_plan_is_active(o.status, v_end) THEN RETURN NULL; END IF;

  SELECT n.code, n.label INTO v_new, v_label
  FROM guild_membership_plans p
  JOIN guild_membership_plans n ON n.guild_id = p.guild_id AND n.code = p.replaced_by_plan_code AND n.pack_type IS NOT NULL
  WHERE p.guild_id = o.guild_id AND p.code = o.plan_code AND NOT p.active AND p.pack_type IS NULL;
  IF v_new IS NULL THEN RETURN NULL; END IF;

  -- Deux anciennes formules vers le même pack, ou pack déjà pris : on garde la ligne qui se renouvelle, sinon la plus longue.
  SELECT * INTO e FROM user_guild_plans WHERE guild_id = o.guild_id AND user_id = o.user_id AND plan_code = v_new FOR UPDATE;
  IF FOUND THEN
    v_old_end := coalesce(e.current_period_end, e.membership_expires_at);
    v_take := NOT public.guild_plan_is_active(e.status, v_old_end)
      OR ((e.cancel_at_period_end OR e.stripe_subscription_id IS NULL)
          AND v_old_end IS NOT NULL AND (v_end IS NULL OR v_end > v_old_end));
  END IF;
  IF v_take THEN
    INSERT INTO user_guild_plans (user_id, guild_id, plan_code, status, current_period_end, membership_expires_at,
      cancel_at_period_end, stripe_customer_id, stripe_subscription_id, payer_user_id, amount_paid_cents, currency, last_payment_at)
    VALUES (o.user_id, o.guild_id, v_new, o.status, o.current_period_end, o.membership_expires_at,
      o.cancel_at_period_end OR _stop_renewal, o.stripe_customer_id, o.stripe_subscription_id, o.payer_user_id,
      o.amount_paid_cents, o.currency, o.last_payment_at)
    ON CONFLICT (user_id, guild_id, plan_code) DO UPDATE SET
      status = EXCLUDED.status, current_period_end = EXCLUDED.current_period_end,
      membership_expires_at = EXCLUDED.membership_expires_at, cancel_at_period_end = EXCLUDED.cancel_at_period_end,
      stripe_customer_id = EXCLUDED.stripe_customer_id, stripe_subscription_id = EXCLUDED.stripe_subscription_id,
      payer_user_id = EXCLUDED.payer_user_id, amount_paid_cents = EXCLUDED.amount_paid_cents,
      currency = EXCLUDED.currency, last_payment_at = EXCLUDED.last_payment_at;
  END IF;

  UPDATE user_guild_plans SET status = 'canceled', cancel_at_period_end = true, stripe_subscription_id = NULL,
    current_period_end = now(), membership_expires_at = now()
  WHERE id = o.id;

  SELECT name INTO v_guild FROM guilds WHERE id = o.guild_id;
  INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id, deep_link_url)
  VALUES (o.user_id, 'GUILD_MEMBERSHIP_CONVERTED', 'Votre adhésion change de formule',
    format('Votre adhésion à %s passe au pack « %s »', v_guild, v_label)
      || coalesce(format(', valable jusqu''au %s', to_char(greatest(v_end, CASE WHEN v_take THEN v_end ELSE v_old_end END), 'DD/MM/YYYY')), '')
      || CASE WHEN _stop_renewal AND v_take THEN '. Elle ne se renouvelle plus automatiquement : à l''échéance, vous choisirez votre pack.' ELSE '.' END,
    'guild', o.guild_id, '/guilds/' || o.guild_id);
  RETURN v_new;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.convert_guild_plan_row(uuid, boolean) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.convert_guild_plan_row(uuid, boolean) TO service_role;

-- Codes déjà payés mais pas encore utilisés : ils donneront le nouveau pack.
CREATE OR REPLACE FUNCTION public.convert_guild_plan_codes(_guild_id uuid)
RETURNS integer LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  WITH done AS (
    UPDATE guild_membership_codes c SET plan_code = n.code
    FROM guild_membership_plans p
    JOIN guild_membership_plans n ON n.guild_id = p.guild_id AND n.code = p.replaced_by_plan_code AND n.pack_type IS NOT NULL
    WHERE c.guild_id = _guild_id AND p.guild_id = c.guild_id AND p.code = c.plan_code
      AND NOT p.active AND p.pack_type IS NULL AND c.redeemed_by_user_id IS NULL AND c.revoked_at IS NULL
    RETURNING 1)
  SELECT count(*)::int FROM done
$$;
REVOKE EXECUTE ON FUNCTION public.convert_guild_plan_codes(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.convert_guild_plan_codes(uuid) TO service_role;
