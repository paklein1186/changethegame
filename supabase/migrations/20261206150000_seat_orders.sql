-- Sièges, étape 2 : formule au prix par siège, et commandes qui appartiennent à l'entité.
-- Retour en arrière : supabase/rollbacks/20261206150000_seat_orders.sql
-- Aucun montant ici : le prix d'un siège est base_amount_cents de la formule, réglé par la guilde.

ALTER TABLE public.guild_membership_plans ADD COLUMN IF NOT EXISTS per_seat boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.guild_membership_plans.per_seat IS 'Formule par siège : montant payé = base_amount_cents × nombre de sièges';
ALTER TABLE public.guild_membership_plans DROP CONSTRAINT IF EXISTS guild_membership_plans_per_seat_check;
ALTER TABLE public.guild_membership_plans ADD CONSTRAINT guild_membership_plans_per_seat_check
  CHECK (NOT per_seat OR (per_extra_person_cents = 0 AND per_small_place_cents = 0 AND per_large_place_cents = 0));

-- Une formule retirée de la vente reste lisible par les personnes qui l'ont encore.
DROP POLICY IF EXISTS "People read the plans they hold" ON public.guild_membership_plans;
CREATE POLICY "People read the plans they hold" ON public.guild_membership_plans FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.user_guild_plans p
                 WHERE p.guild_id = guild_membership_plans.guild_id AND p.plan_code = guild_membership_plans.code AND p.user_id = auth.uid()));

-- Une ligne par paiement. Si une entité paie, la commande est à elle : changer de référent ne change rien ici.
-- ordered_by n'est qu'un historique, facultatif pour survivre à la suppression du compte.
CREATE TABLE IF NOT EXISTS public.guild_seat_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  guild_id uuid NOT NULL REFERENCES public.guilds(id) ON DELETE CASCADE,
  plan_code text NOT NULL,
  payer_entity_type text CHECK (payer_entity_type IN ('GUILD', 'COMPANY')),
  payer_entity_id uuid,
  ordered_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  seats_members integer NOT NULL DEFAULT 0 CHECK (seats_members BETWEEN 0 AND 500),
  seats_tiers integer NOT NULL DEFAULT 0 CHECK (seats_tiers BETWEEN 0 AND 500),
  -- Vrai tant que le siège de la personne qui commande n'est pas attribué. Faux si elle était déjà adhérente.
  own_seat_pending boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'past_due', 'canceled')),
  unit_amount_cents integer NOT NULL CHECK (unit_amount_cents > 0),
  amount_paid_cents integer,
  currency text NOT NULL DEFAULT 'eur',
  current_period_end timestamptz,
  cancel_at_period_end boolean NOT NULL DEFAULT false,
  stripe_customer_id text,
  stripe_subscription_id text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((payer_entity_type IS NULL) = (payer_entity_id IS NULL)),
  -- Sans entité, seats_members compte le siège de la personne qui paie pour elle-même.
  CHECK (seats_members + seats_tiers > 0),
  CHECK (payer_entity_id IS NOT NULL OR seats_members <= 1)
);
CREATE INDEX IF NOT EXISTS idx_guild_seat_orders_entity ON public.guild_seat_orders (payer_entity_type, payer_entity_id);
CREATE INDEX IF NOT EXISTS idx_guild_seat_orders_guild ON public.guild_seat_orders (guild_id, created_at DESC);

ALTER TABLE public.guild_seat_orders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guild_seat_orders FROM anon, authenticated;
-- Les identifiants Stripe ne sortent pas du serveur.
GRANT SELECT (id, guild_id, plan_code, payer_entity_type, payer_entity_id, ordered_by, seats_members, seats_tiers, status,
  unit_amount_cents, amount_paid_cents, currency, current_period_end, cancel_at_period_end, created_at) ON public.guild_seat_orders TO authenticated;
GRANT ALL ON public.guild_seat_orders TO service_role;
-- Commande d'une entité : son référent, le responsable de sa fiche, les admins de la guilde. Commande personnelle : qui l'a passée, et les admins.
DROP POLICY IF EXISTS "Entity overseers and buyers read orders" ON public.guild_seat_orders;
CREATE POLICY "Entity overseers and buyers read orders" ON public.guild_seat_orders FOR SELECT TO authenticated
  USING (CASE WHEN payer_entity_id IS NULL THEN ordered_by = auth.uid() OR public.is_guild_admin(guild_id, auth.uid())
              ELSE public.oversees_entity(guild_id, payer_entity_type, payer_entity_id) END);

ALTER TABLE public.guild_membership_codes ADD COLUMN IF NOT EXISTS order_id uuid REFERENCES public.guild_seat_orders(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_gmc_order ON public.guild_membership_codes (order_id) WHERE order_id IS NOT NULL;

-- Siège « membres » occupé ou prolongé : badge de l'entité qui paie, jusqu'à la fin de la période payée.
CREATE OR REPLACE FUNCTION public.affiliate_seat_occupant()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_rows int;
BEGIN
  IF NEW.destination IS DISTINCT FROM 'membres' OR NEW.redeemed_by_user_id IS NULL OR NEW.revoked_at IS NOT NULL THEN RETURN NEW; END IF;
  INSERT INTO guild_affiliations (guild_id, user_id, entity_type, entity_id, status, source, confirmed_at, ends_at)
  VALUES (NEW.guild_id, NEW.redeemed_by_user_id, NEW.payer_entity_type, NEW.payer_entity_id, 'validated', 'seat', now(), NEW.valid_until)
  ON CONFLICT (guild_id, user_id, entity_type, entity_id, role) DO UPDATE SET status = 'validated', source = 'seat',
    confirmed_at = now(), ends_at = EXCLUDED.ends_at
  -- Un badge obtenu autrement, sans date de fin, n'en reçoit pas une. Un renouvellement ne rend pas un badge retiré.
  WHERE NOT (guild_affiliations.status = 'validated' AND guild_affiliations.ends_at IS NULL)
    AND (TG_OP = 'INSERT' OR OLD.redeemed_by_user_id IS DISTINCT FROM NEW.redeemed_by_user_id
      OR (guild_affiliations.source = 'seat' AND guild_affiliations.ends_at IS NOT DISTINCT FROM OLD.valid_until));
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows > 0 AND (TG_OP = 'INSERT' OR OLD.redeemed_by_user_id IS DISTINCT FROM NEW.redeemed_by_user_id) THEN
    INSERT INTO guild_affiliation_events (guild_id, entity_type, entity_id, action, user_id, actor_user_id, reason)
    VALUES (NEW.guild_id, NEW.payer_entity_type, NEW.payer_entity_id, 'accepted', NEW.redeemed_by_user_id, NEW.redeemed_by_user_id, 'Siège occupé');
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.affiliate_seat_occupant() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS affiliate_seat_occupant ON public.guild_membership_codes;
CREATE TRIGGER affiliate_seat_occupant AFTER INSERT OR UPDATE OF redeemed_by_user_id, valid_until ON public.guild_membership_codes
  FOR EACH ROW EXECUTE FUNCTION public.affiliate_seat_occupant();

-- Peut commander pour une entité : n'importe qui si elle n'a pas de référent ; sinon son référent ou le responsable de sa fiche.
-- Appelée par le serveur avec la personne connectée.
CREATE OR REPLACE FUNCTION public.can_order_seats(p_guild_id uuid, p_entity_type text, p_entity_id uuid, p_user_id uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN NOT coalesce(CASE p_entity_type
      WHEN 'GUILD' THEN p_entity_id <> p_guild_id AND EXISTS (SELECT 1 FROM guilds WHERE id = p_entity_id AND NOT coalesce(is_deleted, false))
      WHEN 'COMPANY' THEN EXISTS (SELECT 1 FROM companies WHERE id = p_entity_id AND NOT coalesce(is_deleted, false)) END, false) THEN 'not_found'
    WHEN coalesce(public.entity_referent(p_guild_id, p_entity_type, p_entity_id), p_user_id) = p_user_id THEN 'ok'
    WHEN CASE p_entity_type WHEN 'GUILD' THEN public.is_guild_admin(p_entity_id, p_user_id)
      ELSE public.is_company_admin(p_entity_id, p_user_id) END THEN 'ok'
    ELSE 'referent_exists' END
$$;
REVOKE ALL ON FUNCTION public.can_order_seats(uuid, text, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.can_order_seats(uuid, text, uuid, uuid) TO service_role;

NOTIFY pgrst, 'reload schema';
