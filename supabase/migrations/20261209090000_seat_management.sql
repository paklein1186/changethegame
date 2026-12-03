-- Sièges, étape 5 : espace du référent. Reprendre ou rendre un siège, refaire un lien, prolonger une commande avec les mêmes
-- sièges, transmettre le rôle. Retour en arrière : supabase/rollbacks/20261209090000_seat_management.sql

-- ---------------------------------------------------------------------------
-- 1. Journal des sièges
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.guild_seat_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  guild_id uuid NOT NULL REFERENCES public.guilds(id) ON DELETE CASCADE,
  seat_id uuid,
  entity_type text,
  entity_id uuid,
  action text NOT NULL CHECK (action IN ('occupied', 'taken_back', 'given_back', 'link_renewed', 'released')),
  -- Pas de clé étrangère : le journal reste lisible après la suppression d'un compte.
  user_id uuid,
  actor_user_id uuid,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_guild_seat_events ON public.guild_seat_events (guild_id, created_at DESC);
ALTER TABLE public.guild_seat_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guild_seat_events FROM anon, authenticated;
GRANT SELECT ON public.guild_seat_events TO authenticated;
GRANT ALL ON public.guild_seat_events TO service_role;
DROP POLICY IF EXISTS "Guild admins and entity overseers read seat events" ON public.guild_seat_events;
CREATE POLICY "Guild admins and entity overseers read seat events" ON public.guild_seat_events FOR SELECT TO authenticated
  USING (CASE WHEN entity_id IS NULL THEN public.is_guild_admin(guild_id, auth.uid()) ELSE public.oversees_entity(guild_id, entity_type, entity_id) END);

CREATE OR REPLACE FUNCTION public.log_seat_occupied()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO guild_seat_events (guild_id, seat_id, entity_type, entity_id, action, user_id, actor_user_id)
  VALUES (NEW.guild_id, NEW.id, NEW.payer_entity_type, NEW.payer_entity_id, 'occupied', NEW.redeemed_by_user_id, NEW.redeemed_by_user_id);
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.log_seat_occupied() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS log_seat_occupied ON public.guild_membership_codes;
CREATE TRIGGER log_seat_occupied AFTER UPDATE OF redeemed_by_user_id ON public.guild_membership_codes
  FOR EACH ROW WHEN (NEW.redeemed_by_user_id IS NOT NULL AND OLD.redeemed_by_user_id IS DISTINCT FROM NEW.redeemed_by_user_id)
  EXECUTE FUNCTION public.log_seat_occupied();

-- ---------------------------------------------------------------------------
-- 2. Reprendre un siège, le rendre, ou refaire son lien
-- ---------------------------------------------------------------------------
-- Même forme que les codes du serveur (XXXX-XXXX-XXXX, sans 0/O ni 1/I/L). Les octets 6 et 8 d'un uuid ne sont pas au hasard.
CREATE OR REPLACE FUNCTION public.new_membership_code()
RETURNS text LANGUAGE sql VOLATILE SET search_path = public AS $$
  SELECT string_agg(substr('23456789ABCDEFGHJKMNPQRSTUVWXYZ', get_byte(u.b, i) % 31 + 1, 1) || CASE WHEN n IN (4, 8) THEN '-' ELSE '' END, '' ORDER BY n)
  FROM (SELECT uuid_send(gen_random_uuid()) AS b OFFSET 0) u, unnest(ARRAY[0, 1, 2, 3, 4, 5, 7, 9, 10, 11, 12, 13]) WITH ORDINALITY AS t(i, n)
$$;
REVOKE ALL ON FUNCTION public.new_membership_code() FROM PUBLIC, anon, authenticated;

-- Terminer un badge n'est pas l'attribuer : la cotisation n'est exigée que pour un badge qui compte encore. Sans cela, reprendre
-- un siège échouait, puisque l'adhésion de la personne s'arrête au même moment.
CREATE OR REPLACE FUNCTION public.enforce_role_dues()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record;
BEGIN
  IF coalesce(auth.role(), '') <> 'authenticated' OR NEW.expires_at <= now() THEN RETURN NEW; END IF;
  SELECT entity_type, entity_id, code, requires_dues INTO r FROM entity_roles WHERE id = NEW.entity_role_id;
  IF r.entity_type <> 'guild' THEN RETURN NEW; END IF;
  IF r.code = 'actif' AND NEW.expires_at IS NULL THEN
    RAISE EXCEPTION 'Le rôle Actif exige une date de fin' USING ERRCODE = '23514';
  END IF;
  IF r.requires_dues AND NOT public.guild_dues_in_order(r.entity_id, NEW.user_id) THEN
    RAISE EXCEPTION 'Cotisation requise : cette personne n''a pas de cotisation en ordre' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END; $$;

-- Par la personne qui gère le siège (manages_seat), un admin de la guilde avec un motif, ou l'occupant, qui le rend.
-- Le jeton change toujours : l'ancien lien ne marche plus.
CREATE OR REPLACE FUNCTION public.take_back_seat(p_seat_id uuid, p_reason text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_reason text := nullif(btrim(left(p_reason, 500)), '');
  s guild_membership_codes%ROWTYPE; v_manager uuid; v_occupant uuid; v_guild text; v_person text;
BEGIN
  SELECT * INTO s FROM guild_membership_codes WHERE id = p_seat_id AND revoked_at IS NULL FOR UPDATE;
  v_manager := coalesce(public.entity_referent(s.guild_id, s.payer_entity_type, s.payer_entity_id), s.payer_user_id);
  v_occupant := s.redeemed_by_user_id;
  IF s.id IS NULL OR v_uid IS NULL OR NOT coalesce(v_uid = v_manager OR v_uid = v_occupant OR public.is_guild_admin(s.guild_id, v_uid), false) THEN
    RAISE EXCEPTION 'Seat not found' USING ERRCODE = '42501';
  END IF;
  IF v_uid IS DISTINCT FROM v_manager AND v_uid IS DISTINCT FROM v_occupant AND v_reason IS NULL THEN
    RAISE EXCEPTION 'reason_missing' USING ERRCODE = '22023';
  END IF;
  -- Le référent transmet d'abord son rôle : son badge dépend peut-être de ce siège.
  IF v_occupant = public.entity_referent(s.guild_id, s.payer_entity_type, s.payer_entity_id) THEN RAISE EXCEPTION 'is_referent' USING ERRCODE = '22023'; END IF;

  UPDATE guild_membership_codes SET code = public.new_membership_code(), redeemed_by_user_id = NULL, redeemed_at = NULL,
    occupant_entity_type = NULL, occupant_entity_id = NULL WHERE id = s.id;
  INSERT INTO guild_seat_events (guild_id, seat_id, entity_type, entity_id, action, user_id, actor_user_id, reason)
  VALUES (s.guild_id, s.id, s.payer_entity_type, s.payer_entity_id,
    CASE WHEN v_occupant IS NULL THEN 'link_renewed' WHEN v_uid = v_occupant THEN 'given_back' ELSE 'taken_back' END, v_occupant, v_uid, v_reason);
  IF v_occupant IS NULL THEN RETURN; END IF;

  -- L'adhésion tenue par ce siège s'arrête et n'est plus reliée à la commande : un renouvellement ne la ranime pas.
  UPDATE user_guild_plans SET status = 'canceled', current_period_end = least(coalesce(current_period_end, now()), now()),
    membership_expires_at = least(coalesce(membership_expires_at, now()), now()), stripe_subscription_id = NULL, payer_user_id = NULL
  WHERE guild_id = s.guild_id AND user_id = v_occupant AND plan_code = s.plan_code AND stripe_subscription_id = s.stripe_subscription_id;
  UPDATE user_guild_memberships SET stripe_subscription_id = NULL, payer_user_id = NULL
  WHERE guild_id = s.guild_id AND user_id = v_occupant AND stripe_subscription_id = s.stripe_subscription_id;

  -- Le badge reçu avec le siège s'arrête aussi ; un badge obtenu autrement reste.
  IF s.destination = 'membres' THEN
    UPDATE guild_affiliations SET ends_at = now()
    WHERE guild_id = s.guild_id AND user_id = v_occupant AND entity_type = s.payer_entity_type AND entity_id = s.payer_entity_id
      AND role = 'membre' AND source = 'seat' AND status = 'validated' AND (ends_at IS NULL OR ends_at > now());
    IF FOUND THEN
      INSERT INTO guild_affiliation_events (guild_id, entity_type, entity_id, action, user_id, actor_user_id, reason)
      VALUES (s.guild_id, s.payer_entity_type, s.payer_entity_id, 'ended', v_occupant, v_uid, coalesce(v_reason, 'Siège libéré'));
    END IF;
  END IF;

  SELECT name INTO v_guild FROM guilds WHERE id = s.guild_id;
  SELECT name INTO v_person FROM profiles WHERE user_id = v_occupant LIMIT 1;
  INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id, deep_link_url)
  SELECT n.uid, 'GUILD_SEAT_TAKEN_BACK', n.title, n.body, 'GUILD', s.guild_id::text, '/rejoindre/' || s.guild_id
  FROM (VALUES
    (v_occupant, 'Votre siège a été repris', 'Le siège qui vous faisait adhérer à ' || v_guild || ' a été repris. Vos autres adhésions ne changent pas.'),
    (v_manager, 'Un siège est de nouveau libre', coalesce(v_person, 'Une personne') || ' n''occupe plus de siège à ' || v_guild || '. Un nouveau lien est prêt.')
  ) AS n(uid, title, body) WHERE n.uid IS NOT NULL AND n.uid <> v_uid;
END $$;
REVOKE ALL ON FUNCTION public.take_back_seat(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.take_back_seat(uuid, text) TO authenticated;

-- Rôle transmis : le nouveau référent et l'ancien sont prévenus. Nommé par un paiement : notify_affiliation s'en charge.
CREATE OR REPLACE FUNCTION public.notify_referent_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_entity text; v_person text; v_guild text;
BEGIN
  SELECT coalesce((SELECT name FROM guilds WHERE NEW.entity_type = 'GUILD' AND id = NEW.entity_id),
                  (SELECT name FROM companies WHERE NEW.entity_type = 'COMPANY' AND id = NEW.entity_id), '?') INTO v_entity;
  SELECT name INTO v_guild FROM guilds WHERE id = NEW.guild_id;
  SELECT name INTO v_person FROM profiles WHERE user_id = NEW.user_id LIMIT 1;
  INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id, deep_link_url)
  SELECT x.uid, 'GUILD_REFERENT_SET', 'Nouveau référent',
    CASE WHEN x.uid = NEW.user_id THEN 'Vous êtes maintenant référent de « ' || v_entity || ' » à ' || v_guild || ' : vous gérez ses sièges.'
      ELSE coalesce(v_person, 'Une autre personne') || ' est maintenant référent de « ' || v_entity || ' » à ' || v_guild || '.' END,
    'GUILD', NEW.guild_id::text, '/rejoindre/' || NEW.guild_id
  FROM unnest(ARRAY[NEW.user_id, NEW.previous_user_id]) AS x(uid)
  WHERE x.uid IS NOT NULL AND x.uid <> NEW.actor_user_id AND EXISTS (SELECT 1 FROM auth.users u WHERE u.id = x.uid);
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.notify_referent_change() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS notify_referent_change ON public.guild_affiliation_events;
CREATE TRIGGER notify_referent_change AFTER INSERT ON public.guild_affiliation_events FOR EACH ROW
  WHEN (NEW.action IN ('referent_set', 'referent_transferred') AND NEW.reason IS DISTINCT FROM 'Paiement')
  EXECUTE FUNCTION public.notify_referent_change();

-- ---------------------------------------------------------------------------
-- 3. Prolonger une commande avec les mêmes sièges
-- ---------------------------------------------------------------------------
-- Une nouvelle commande, qui reprend les sièges choisis avec leurs occupants. L'ancienne devient « renewed ».
ALTER TABLE public.guild_seat_orders
  ADD COLUMN IF NOT EXISTS renews_order_id uuid REFERENCES public.guild_seat_orders(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS renewed_seat_ids uuid[];
ALTER TABLE public.guild_seat_orders DROP CONSTRAINT IF EXISTS guild_seat_orders_status_check;
ALTER TABLE public.guild_seat_orders ADD CONSTRAINT guild_seat_orders_status_check
  CHECK (status IN ('pending', 'active', 'past_due', 'canceled', 'renewed'));
GRANT SELECT (renews_order_id) ON public.guild_seat_orders TO authenticated;

-- Payer la suite d'une commande, ouvrir sa gestion Stripe : le référent de l'entité ou le responsable de sa fiche.
CREATE OR REPLACE FUNCTION public.manages_entity_orders(p_guild_id uuid, p_entity_type text, p_entity_id uuid, p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p_user_id IS NOT NULL AND coalesce(public.entity_referent(p_guild_id, p_entity_type, p_entity_id) = p_user_id
    OR CASE p_entity_type WHEN 'GUILD' THEN public.is_guild_admin(p_entity_id, p_user_id)
      WHEN 'COMPANY' THEN public.is_company_admin(p_entity_id, p_user_id) END, false)
$$;
REVOKE ALL ON FUNCTION public.manages_entity_orders(uuid, text, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.manages_entity_orders(uuid, text, uuid, uuid) TO service_role;

-- Paiement confirmé : les sièges passent à la nouvelle commande, avec leurs jetons et leurs occupants. Rejouable : un siège déjà
-- repris ne bouge plus. Les adhésions des occupants sont prolongées ensuite par extendBeneficiaries.
CREATE OR REPLACE FUNCTION public.renew_order_seats(p_order_id uuid, p_subscription_id text, p_end timestamptz)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o guild_seat_orders%ROWTYPE; s record; v_stays boolean; v_moved int := 0;
BEGIN
  SELECT * INTO o FROM guild_seat_orders WHERE id = p_order_id AND renewed_seat_ids IS NOT NULL FOR UPDATE;
  IF o.id IS NULL THEN RETURN 0; END IF;
  PERFORM 1 FROM guild_membership_codes WHERE id = ANY(o.renewed_seat_ids) FOR UPDATE;
  FOR s IN
    -- Rangs refaits, « membres » d'abord : syncOrderSeats retrouve les mêmes.
    SELECT c.id, c.redeemed_by_user_id AS occupant, c.stripe_subscription_id AS sub, c.plan_code,
      row_number() OVER (ORDER BY c.destination, c.created_at, c.position) AS rank
    FROM guild_membership_codes c
    WHERE c.id = ANY(o.renewed_seat_ids) AND c.guild_id = o.guild_id AND c.payer_entity_type = o.payer_entity_type
      AND c.payer_entity_id = o.payer_entity_id AND c.revoked_at IS NULL AND c.order_id IS DISTINCT FROM o.id
  LOOP
    v_moved := v_moved + 1;
    -- L'occupant a entre-temps une autre adhésion à cette formule : son siège est libéré, avec un nouveau jeton.
    v_stays := s.occupant IS NULL OR EXISTS (SELECT 1 FROM user_guild_plans up WHERE up.guild_id = o.guild_id AND up.user_id = s.occupant
      AND up.plan_code = s.plan_code AND up.stripe_subscription_id = s.sub);
    IF v_stays THEN
      UPDATE guild_membership_codes SET order_id = o.id, stripe_subscription_id = p_subscription_id, position = s.rank, valid_until = p_end,
        payer_user_id = o.ordered_by WHERE id = s.id;
      UPDATE user_guild_plans SET stripe_subscription_id = p_subscription_id, payer_user_id = o.ordered_by
      WHERE guild_id = o.guild_id AND user_id = s.occupant AND plan_code = s.plan_code AND stripe_subscription_id = s.sub;
    ELSE
      UPDATE guild_membership_codes SET order_id = o.id, stripe_subscription_id = p_subscription_id, position = s.rank, valid_until = p_end,
        payer_user_id = o.ordered_by, code = public.new_membership_code(), redeemed_by_user_id = NULL, redeemed_at = NULL,
        occupant_entity_type = NULL, occupant_entity_id = NULL WHERE id = s.id;
      INSERT INTO guild_seat_events (guild_id, seat_id, entity_type, entity_id, action, user_id, reason)
      VALUES (o.guild_id, s.id, o.payer_entity_type, o.payer_entity_id, 'released', s.occupant, 'Autre adhésion en cours');
    END IF;
  END LOOP;
  UPDATE guild_seat_orders SET status = 'renewed' WHERE id = o.renews_order_id;
  RETURN v_moved;
END $$;
REVOKE ALL ON FUNCTION public.renew_order_seats(uuid, text, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.renew_order_seats(uuid, text, timestamptz) TO service_role;

-- ---------------------------------------------------------------------------
-- 4. L'espace du référent
-- ---------------------------------------------------------------------------
-- Avec p_guild_id : les entités que la personne suit dans cette guilde (référent ou responsable de la fiche), et les sièges
-- qu'elle a offerts en son nom. Avec p_entity_* : toutes les guildes où cette entité a un référent ou des sièges.
-- Les jetons ne sont remis qu'à la personne qui gère le siège. Sièges expirés gardés 180 jours, le temps de les prolonger.
CREATE OR REPLACE FUNCTION public.seat_spaces(p_guild_id uuid DEFAULT NULL, p_entity_type text DEFAULT NULL, p_entity_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH known AS (
    SELECT guild_id, entity_type, entity_id FROM guild_affiliations
    WHERE role = 'referent' AND (guild_id = p_guild_id OR (entity_type = p_entity_type AND entity_id = p_entity_id))
    UNION
    SELECT guild_id, payer_entity_type, payer_entity_id FROM guild_membership_codes
    WHERE payer_entity_id IS NOT NULL AND revoked_at IS NULL AND (valid_until IS NULL OR valid_until > now() - interval '180 days')
      AND (guild_id = p_guild_id OR (payer_entity_type = p_entity_type AND payer_entity_id = p_entity_id))
  ), space AS (
    SELECT k.guild_id, k.entity_type, k.entity_id, public.entity_referent(k.guild_id, k.entity_type, k.entity_id) AS referent
    FROM known k
    WHERE (p_guild_id IS NULL OR k.guild_id = p_guild_id)
      AND (p_entity_id IS NULL OR (k.entity_type = p_entity_type AND k.entity_id = p_entity_id))
      AND public.manages_entity_orders(k.guild_id, k.entity_type, k.entity_id, auth.uid())
    UNION ALL
    SELECT p_guild_id, NULL, NULL, NULL WHERE p_guild_id IS NOT NULL AND p_entity_id IS NULL
  ), batch AS (
    SELECT sp.guild_id, sp.entity_type, sp.entity_id, coalesce(c.order_id::text, c.stripe_subscription_id) AS key, c.order_id, c.plan_code,
      max(c.valid_until) AS ends, min(c.created_at) AS since,
      jsonb_agg(jsonb_build_object(
        'id', c.id, 'destination', c.destination, 'since', c.redeemed_at,
        'code', CASE WHEN c.redeemed_by_user_id IS NULL AND (c.valid_until IS NULL OR c.valid_until > now())
          AND public.manages_seat(c.guild_id, c.payer_user_id, c.payer_entity_type, c.payer_entity_id) THEN c.code END,
        'occupant_id', c.redeemed_by_user_id, 'occupant_name', (SELECT p.name FROM profiles p WHERE p.user_id = c.redeemed_by_user_id LIMIT 1),
        'occupant_entity', coalesce((SELECT g.name FROM guilds g WHERE c.occupant_entity_type = 'GUILD' AND g.id = c.occupant_entity_id),
          (SELECT co.name FROM companies co WHERE c.occupant_entity_type = 'COMPANY' AND co.id = c.occupant_entity_id))
      ) ORDER BY c.destination, c.created_at, c.position) AS seats
    FROM space sp JOIN guild_membership_codes c ON c.guild_id = sp.guild_id AND c.revoked_at IS NULL
      AND (c.valid_until IS NULL OR c.valid_until > now() - interval '180 days')
      AND CASE WHEN sp.entity_id IS NULL THEN c.payer_entity_id IS NULL AND c.payer_user_id = auth.uid()
        ELSE c.payer_entity_type = sp.entity_type AND c.payer_entity_id = sp.entity_id END
    GROUP BY 1, 2, 3, 4, 5, 6
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'guild_id', sp.guild_id, 'guild_name', g.name, 'entity_type', sp.entity_type, 'entity_id', sp.entity_id,
    'entity_name', coalesce((SELECT e.name FROM guilds e WHERE sp.entity_type = 'GUILD' AND e.id = sp.entity_id),
      (SELECT e.name FROM companies e WHERE sp.entity_type = 'COMPANY' AND e.id = sp.entity_id)),
    'referent_id', sp.referent, 'referent_name', (SELECT p.name FROM profiles p WHERE p.user_id = sp.referent LIMIT 1),
    'can_manage', sp.entity_id IS NULL OR sp.referent = auth.uid(),
    'members', coalesce((SELECT jsonb_agg(jsonb_build_object('id', a.user_id, 'name', (SELECT p.name FROM profiles p WHERE p.user_id = a.user_id LIMIT 1)))
      FROM guild_affiliations a WHERE a.guild_id = sp.guild_id AND a.entity_type = sp.entity_type AND a.entity_id = sp.entity_id AND a.role = 'membre'
        AND a.status = 'validated' AND (a.ends_at IS NULL OR a.ends_at > now()) AND a.user_id IS DISTINCT FROM sp.referent), '[]'::jsonb),
    'orders', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'key', b.key, 'order_id', o.id, 'plan_code', b.plan_code, 'ends', b.ends, 'status', o.status, 'seats', b.seats,
        'renews', coalesce(o.status IN ('active', 'past_due') AND o.stripe_subscription_id LIKE 'sub\_%' AND NOT o.cancel_at_period_end, false),
        'has_billing', o.stripe_customer_id IS NOT NULL AND sp.entity_id IS NOT NULL,
        'label', pl.label,
        -- Prix d'un siège aujourd'hui ; vide si la formule n'est plus proposée : la commande ne se prolonge plus.
        'plan', CASE WHEN pl.active AND pl.per_seat AND o.payer_entity_id IS NOT NULL THEN jsonb_build_object('code', pl.code, 'billing_interval', pl.billing_interval,
          'base_amount_cents', pl.base_amount_cents, 'currency', pl.currency, 'transfer_allowed', pl.transfer_allowed) END
      ) ORDER BY b.ends DESC NULLS FIRST, b.since)
      FROM batch b LEFT JOIN guild_seat_orders o ON o.id = b.order_id
      LEFT JOIN guild_membership_plans pl ON pl.guild_id = b.guild_id AND pl.code = b.plan_code
      WHERE b.guild_id = sp.guild_id AND b.entity_id IS NOT DISTINCT FROM sp.entity_id), '[]'::jsonb)
  ) ORDER BY g.name, sp.entity_id IS NULL), '[]'::jsonb)
  FROM space sp JOIN guilds g ON g.id = sp.guild_id
  WHERE auth.uid() IS NOT NULL AND (sp.entity_id IS NOT NULL OR EXISTS (SELECT 1 FROM batch b WHERE b.guild_id = sp.guild_id AND b.entity_id IS NULL))
$$;
REVOKE ALL ON FUNCTION public.seat_spaces(uuid, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.seat_spaces(uuid, text, uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
