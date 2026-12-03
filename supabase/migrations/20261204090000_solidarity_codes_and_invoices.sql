-- Étape 3 du chantier adhésions : codes solidaires gérés par les admins, paiement sur facture et virement.

-- ---------------------------------------------------------------------------
-- 1. Codes solidaires : une réduction en euros, saisie au paiement, valable pour tous les packs et formules de la guilde.
-- ---------------------------------------------------------------------------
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
  -- reserved : paiement ouvert, place gardée jusqu'à reserved_until ; used : paiement reçu ou facture émise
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
    ON CONFLICT (code_id, user_id) DO UPDATE SET plan_code = EXCLUDED.plan_code, reserved_until = EXCLUDED.reserved_until
    RETURNING x.id INTO v_id;
  END IF;
  RETURN QUERY SELECT v_id, c.amount_off_cents, c.on_renewals, NULL::text;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.use_solidarity_code(uuid, text, uuid, text, boolean, integer) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.use_solidarity_code(uuid, text, uuid, text, boolean, integer) TO service_role;

-- ---------------------------------------------------------------------------
-- 2. Paiement sur facture et virement. La facture est émise par Stripe, sur le compte de la guilde ;
--    l'adhésion commence quand le paiement est reçu (constaté par Stripe, ou par un admin pour un virement).
-- ---------------------------------------------------------------------------
ALTER TABLE public.guild_membership_plans ADD COLUMN IF NOT EXISTS invoice_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.guild_membership_plans.invoice_allowed IS 'Cette formule peut être payée sur facture et par virement';

-- À part de guilds, qui est lisible par tous : le bas de facture contient le compte bancaire de la guilde.
CREATE TABLE IF NOT EXISTS public.guild_invoice_settings (
  guild_id uuid PRIMARY KEY REFERENCES public.guilds(id) ON DELETE CASCADE,
  footer text CHECK (char_length(footer) <= 2000),
  due_days integer NOT NULL DEFAULT 30 CHECK (due_days BETWEEN 1 AND 120),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.guild_invoice_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guild_invoice_settings FROM anon;
GRANT SELECT, INSERT, UPDATE ON public.guild_invoice_settings TO authenticated;
GRANT ALL ON public.guild_invoice_settings TO service_role;
DROP POLICY IF EXISTS "Guild admins manage invoice settings" ON public.guild_invoice_settings;
CREATE POLICY "Guild admins manage invoice settings" ON public.guild_invoice_settings FOR ALL TO authenticated
  USING (public.is_guild_admin(guild_id, (select auth.uid())))
  WITH CHECK (public.is_guild_admin(guild_id, (select auth.uid())));

CREATE TABLE IF NOT EXISTS public.guild_invoice_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  guild_id uuid NOT NULL REFERENCES public.guilds(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  plan_code text NOT NULL,
  places integer,
  amount_cents integer NOT NULL,
  currency text NOT NULL DEFAULT 'eur',
  billing jsonb NOT NULL DEFAULT '{}'::jsonb,
  solidarity_use_id uuid REFERENCES public.guild_solidarity_code_uses(id) ON DELETE SET NULL,
  -- creating : facture en cours d'émission chez Stripe
  status text NOT NULL DEFAULT 'creating' CHECK (status IN ('creating', 'open', 'paid', 'canceled')),
  stripe_customer_id text,
  stripe_subscription_id text,
  stripe_invoice_id text,
  invoice_number text,
  hosted_invoice_url text,
  due_at timestamptz,
  paid_at timestamptz,
  -- Admin qui a constaté le virement ; vide si Stripe a encaissé lui-même.
  marked_paid_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- Une seule facture en attente par personne et par formule.
CREATE UNIQUE INDEX IF NOT EXISTS guild_invoice_orders_one_open
  ON public.guild_invoice_orders (guild_id, user_id, plan_code) WHERE status IN ('creating', 'open');
CREATE INDEX IF NOT EXISTS guild_invoice_orders_subscription_idx ON public.guild_invoice_orders (stripe_subscription_id);
ALTER TABLE public.guild_invoice_orders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guild_invoice_orders FROM anon, authenticated;
GRANT SELECT ON public.guild_invoice_orders TO authenticated;
GRANT ALL ON public.guild_invoice_orders TO service_role;
DROP POLICY IF EXISTS "Payer and guild admins read invoice orders" ON public.guild_invoice_orders;
CREATE POLICY "Payer and guild admins read invoice orders" ON public.guild_invoice_orders FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()) OR public.is_guild_admin(guild_id, (select auth.uid())));
