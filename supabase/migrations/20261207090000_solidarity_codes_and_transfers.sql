-- Sièges, étape 3 : codes solidaires gérés par les admins, paiement par virement, rappels avant la fin d'une adhésion.
-- Retour en arrière : supabase/rollbacks/20261207090000_solidarity_codes_and_transfers.sql

-- 1. Codes solidaires : une réduction en euros, saisie au paiement, valable pour toutes les formules en euros de la guilde.
CREATE TABLE IF NOT EXISTS public.guild_solidarity_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  guild_id uuid NOT NULL REFERENCES public.guilds(id) ON DELETE CASCADE,
  -- Huit caractères au moins : un code ne se devine pas.
  code text NOT NULL CHECK (code ~ '^[A-Z0-9]{8,24}$'),
  note text CHECK (char_length(note) <= 300),
  amount_off_cents integer NOT NULL CHECK (amount_off_cents BETWEEN 1 AND 1000000),
  -- Faux : réduction la première année seulement. Vrai : le prix réduit reste aux renouvellements.
  on_renewals boolean NOT NULL DEFAULT false,
  max_uses integer CHECK (max_uses BETWEEN 1 AND 10000),
  expires_at timestamptz,
  active boolean NOT NULL DEFAULT true,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (guild_id, code)
);

CREATE TABLE IF NOT EXISTS public.guild_solidarity_code_uses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code_id uuid NOT NULL REFERENCES public.guild_solidarity_codes(id),
  guild_id uuid NOT NULL REFERENCES public.guilds(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  plan_code text NOT NULL,
  amount_off_cents integer NOT NULL,
  -- reserved : paiement ouvert, place gardée jusqu'à reserved_until ; used : paiement reçu ou virement demandé
  status text NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved', 'used')),
  reserved_until timestamptz NOT NULL,
  used_at timestamptz,
  -- Page de paiement qui détient ce code : une seule à la fois, sinon la réduction servirait deux fois.
  stripe_session_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (code_id, user_id)
);

ALTER TABLE public.guild_solidarity_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guild_solidarity_code_uses ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guild_solidarity_codes, public.guild_solidarity_code_uses FROM anon, authenticated;
GRANT SELECT ON public.guild_solidarity_codes, public.guild_solidarity_code_uses TO authenticated;
-- Le montant et le code d'un code créé ne changent plus : on le suspend et on en crée un autre.
GRANT INSERT (guild_id, code, note, amount_off_cents, on_renewals, max_uses, expires_at) ON public.guild_solidarity_codes TO authenticated;
GRANT UPDATE (note, max_uses, expires_at, active) ON public.guild_solidarity_codes TO authenticated;
GRANT ALL ON public.guild_solidarity_codes, public.guild_solidarity_code_uses TO service_role;

DROP POLICY IF EXISTS "Guild admins manage solidarity codes" ON public.guild_solidarity_codes;
CREATE POLICY "Guild admins manage solidarity codes" ON public.guild_solidarity_codes FOR ALL TO authenticated
  USING (public.is_guild_admin(guild_id, (select auth.uid())))
  WITH CHECK (public.is_guild_admin(guild_id, (select auth.uid())));
DROP POLICY IF EXISTS "Guild admins read solidarity code uses" ON public.guild_solidarity_code_uses;
CREATE POLICY "Guild admins read solidarity code uses" ON public.guild_solidarity_code_uses FOR SELECT TO authenticated
  USING (public.is_guild_admin(guild_id, (select auth.uid())));

-- Vérifie un code et, si _reserve, garde une utilisation le temps du paiement. Appelée par les fonctions serveur :
-- le verrou sur le code empêche deux personnes de prendre la dernière utilisation.
CREATE OR REPLACE FUNCTION public.use_solidarity_code(
  _guild_id uuid, _code text, _user_id uuid, _plan_code text, _reserve boolean, _minutes integer DEFAULT 65)
RETURNS TABLE (use_id uuid, amount_off_cents integer, on_renewals boolean, reason text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  c guild_solidarity_codes%ROWTYPE;
  u guild_solidarity_code_uses%ROWTYPE;
  v_taken integer; v_id uuid;
BEGIN
  SELECT * INTO c FROM guild_solidarity_codes s
  WHERE s.guild_id = _guild_id AND s.code = upper(regexp_replace(coalesce(_code, ''), '[^A-Za-z0-9]', '', 'g')) FOR UPDATE;
  IF NOT FOUND OR NOT c.active OR (c.expires_at IS NOT NULL AND c.expires_at <= now()) THEN
    RETURN QUERY SELECT NULL::uuid, NULL::integer, NULL::boolean, 'invalid'::text; RETURN;
  END IF;
  SELECT * INTO u FROM guild_solidarity_code_uses x WHERE x.code_id = c.id AND x.user_id = _user_id;
  IF FOUND AND u.status = 'used' THEN
    RETURN QUERY SELECT NULL::uuid, NULL::integer, NULL::boolean, 'already_used'::text; RETURN;
  END IF;
  SELECT count(*) INTO v_taken FROM guild_solidarity_code_uses x
  WHERE x.code_id = c.id AND x.user_id <> _user_id AND (x.status = 'used' OR x.reserved_until > now());
  IF c.max_uses IS NOT NULL AND v_taken >= c.max_uses THEN
    RETURN QUERY SELECT NULL::uuid, NULL::integer, NULL::boolean, 'exhausted'::text; RETURN;
  END IF;
  IF _reserve THEN
    INSERT INTO guild_solidarity_code_uses AS x (code_id, guild_id, user_id, plan_code, amount_off_cents, reserved_until)
    VALUES (c.id, _guild_id, _user_id, _plan_code, c.amount_off_cents, now() + make_interval(mins => _minutes))
    ON CONFLICT (code_id, user_id) DO UPDATE SET plan_code = EXCLUDED.plan_code, reserved_until = EXCLUDED.reserved_until,
      -- Réservation échue : sa page de paiement a expiré, elle ne retient plus le code.
      stripe_session_id = CASE WHEN x.reserved_until > now() THEN x.stripe_session_id END
    RETURNING x.id INTO v_id;
  END IF;
  RETURN QUERY SELECT v_id, c.amount_off_cents, c.on_renewals, NULL::text;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.use_solidarity_code(uuid, text, uuid, text, boolean, integer) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.use_solidarity_code(uuid, text, uuid, text, boolean, integer) TO service_role;

-- 2. Paiement par virement, pour les formules par siège. La facture vient de la comptabilité de la guilde (Odoo pour
--    Trois-Tiers), pas d'ici : la commande garde la demande, l'adresse de facturation et le numéro de facture. L'adhésion
--    commence quand un admin confirme le virement, et dure une période entière à partir de ce jour.
ALTER TABLE public.guild_membership_plans ADD COLUMN IF NOT EXISTS transfer_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.guild_membership_plans.transfer_allowed IS 'Formule par siège payable par virement, sur facture de la guilde';
ALTER TABLE public.guild_membership_plans DROP CONSTRAINT IF EXISTS guild_membership_plans_transfer_check;
ALTER TABLE public.guild_membership_plans ADD CONSTRAINT guild_membership_plans_transfer_check CHECK (NOT transfer_allowed OR per_seat);

ALTER TABLE public.guild_seat_orders
  ADD COLUMN IF NOT EXISTS payment_method text NOT NULL DEFAULT 'card' CHECK (payment_method IN ('card', 'transfer')),
  ADD COLUMN IF NOT EXISTS amount_due_cents integer CHECK (amount_due_cents > 0),
  ADD COLUMN IF NOT EXISTS billing jsonb,
  -- Communication du virement tant que la facture n'a pas de numéro.
  ADD COLUMN IF NOT EXISTS reference text UNIQUE,
  ADD COLUMN IF NOT EXISTS invoice_number text CHECK (char_length(invoice_number) <= 60),
  ADD COLUMN IF NOT EXISTS received_at timestamptz,
  ADD COLUMN IF NOT EXISTS received_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS solidarity_use_id uuid REFERENCES public.guild_solidarity_code_uses(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS renewal_reminder_sent_for timestamptz;
GRANT SELECT (payment_method, amount_due_cents, billing, reference, invoice_number, received_at, received_by) ON public.guild_seat_orders TO authenticated;

-- Un seul virement attendu par payeur et par formule : un double clic ne crée pas deux demandes.
CREATE UNIQUE INDEX IF NOT EXISTS guild_seat_orders_one_transfer_person ON public.guild_seat_orders (guild_id, plan_code, ordered_by)
  WHERE payment_method = 'transfer' AND status = 'pending' AND payer_entity_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS guild_seat_orders_one_transfer_entity ON public.guild_seat_orders (guild_id, plan_code, payer_entity_type, payer_entity_id)
  WHERE payment_method = 'transfer' AND status = 'pending' AND payer_entity_id IS NOT NULL;

-- La personne qui a demandé un virement pour une entité n'en est pas encore référente : elle lit sa demande en attente.
DROP POLICY IF EXISTS "Buyers read their awaited transfers" ON public.guild_seat_orders;
CREATE POLICY "Buyers read their awaited transfers" ON public.guild_seat_orders FOR SELECT TO authenticated
  USING (ordered_by = (SELECT auth.uid()) AND payment_method = 'transfer' AND status = 'pending');

-- À part de guilds, qui est lisible par tous : le texte contient le compte bancaire de la guilde.
CREATE TABLE IF NOT EXISTS public.guild_transfer_settings (
  guild_id uuid PRIMARY KEY REFERENCES public.guilds(id) ON DELETE CASCADE,
  instructions text CHECK (char_length(instructions) <= 2000),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.guild_transfer_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guild_transfer_settings FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.guild_transfer_settings TO authenticated;
GRANT ALL ON public.guild_transfer_settings TO service_role;
DROP POLICY IF EXISTS "Guild admins manage transfer settings" ON public.guild_transfer_settings;
CREATE POLICY "Guild admins manage transfer settings" ON public.guild_transfer_settings FOR ALL TO authenticated
  USING (public.is_guild_admin(guild_id, (SELECT auth.uid())))
  WITH CHECK (public.is_guild_admin(guild_id, (SELECT auth.uid())));
DROP POLICY IF EXISTS "People with an awaited transfer read the instructions" ON public.guild_transfer_settings;
CREATE POLICY "People with an awaited transfer read the instructions" ON public.guild_transfer_settings FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.guild_seat_orders o WHERE o.guild_id = guild_transfer_settings.guild_id
                 AND o.ordered_by = (SELECT auth.uid()) AND o.payment_method = 'transfer' AND o.status = 'pending'));

-- 3. Rappels de fin d'adhésion déjà partis : un seul par échéance et par palier (30, 7 ou 1 jour avant).
CREATE TABLE IF NOT EXISTS public.guild_expiry_reminders (
  -- Ligne de user_guild_plans, ou commande de guild_seat_orders.
  subject_id uuid NOT NULL,
  period_end timestamptz NOT NULL,
  days smallint NOT NULL CHECK (days IN (1, 7, 30)),
  sent_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (subject_id, period_end, days)
);
ALTER TABLE public.guild_expiry_reminders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guild_expiry_reminders FROM anon, authenticated;
GRANT ALL ON public.guild_expiry_reminders TO service_role;

NOTIFY pgrst, 'reload schema';
