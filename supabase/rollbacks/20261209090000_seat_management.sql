-- Annule 20261209090000_seat_management.sql. À lancer à la main, avant le retour en arrière de 20261208090000.
-- Perdus : journal des sièges, lien entre une commande et celle qu'elle prolonge. Gardés : les sièges et les adhésions prolongés.
BEGIN;
DROP FUNCTION IF EXISTS public.seat_spaces(uuid, text, uuid);
DROP FUNCTION IF EXISTS public.renew_order_seats(uuid, text, timestamptz);
DROP FUNCTION IF EXISTS public.manages_entity_orders(uuid, text, uuid, uuid);
UPDATE public.guild_seat_orders SET status = 'canceled' WHERE status = 'renewed';
ALTER TABLE public.guild_seat_orders DROP CONSTRAINT IF EXISTS guild_seat_orders_status_check;
ALTER TABLE public.guild_seat_orders ADD CONSTRAINT guild_seat_orders_status_check CHECK (status IN ('pending', 'active', 'past_due', 'canceled'));
ALTER TABLE public.guild_seat_orders DROP COLUMN IF EXISTS renews_order_id, DROP COLUMN IF EXISTS renewed_seat_ids;
DROP TRIGGER IF EXISTS notify_referent_change ON public.guild_affiliation_events;
DROP FUNCTION IF EXISTS public.notify_referent_change();
DROP FUNCTION IF EXISTS public.take_back_seat(uuid, text);
DROP TRIGGER IF EXISTS log_seat_occupied ON public.guild_membership_codes;
DROP FUNCTION IF EXISTS public.log_seat_occupied();
DROP FUNCTION IF EXISTS public.new_membership_code();
DROP TABLE IF EXISTS public.guild_seat_events;
-- Version de drizzle/migrations/0047_guild_roles_badge_catalogue.sql, à l'identique.
CREATE OR REPLACE FUNCTION public.enforce_role_dues()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record;
BEGIN
  IF coalesce(auth.role(), '') <> 'authenticated' THEN RETURN NEW; END IF;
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
NOTIFY pgrst, 'reload schema';
COMMIT;
