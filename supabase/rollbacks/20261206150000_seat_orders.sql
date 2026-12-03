-- Annule 20261206150000_seat_orders.sql. À lancer à la main, avant le retour en arrière de 20261206090000.
-- Perdus : les commandes (les abonnements Stripe continuent, à gérer dans Stripe). Gardés : les sièges et les badges.
BEGIN;
DROP FUNCTION IF EXISTS public.can_order_seats(uuid, text, uuid, uuid);
DROP TRIGGER IF EXISTS affiliate_seat_occupant ON public.guild_membership_codes;
DROP FUNCTION IF EXISTS public.affiliate_seat_occupant();
ALTER TABLE public.guild_membership_codes DROP COLUMN IF EXISTS order_id;
DROP TABLE IF EXISTS public.guild_seat_orders;
DROP POLICY IF EXISTS "People read the plans they hold" ON public.guild_membership_plans;
ALTER TABLE public.guild_membership_plans DROP CONSTRAINT IF EXISTS guild_membership_plans_per_seat_check;
ALTER TABLE public.guild_membership_plans DROP COLUMN IF EXISTS per_seat;
NOTIFY pgrst, 'reload schema';
COMMIT;
