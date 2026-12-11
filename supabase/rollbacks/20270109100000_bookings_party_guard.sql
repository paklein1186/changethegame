-- Annule 20270109100000_bookings_party_guard.sql (rouvre la faille décrite dans la migration).
DROP TRIGGER IF EXISTS trg_bookings_update_guard ON public.bookings;
DROP FUNCTION IF EXISTS public.bookings_update_guard();
DROP TRIGGER IF EXISTS trg_bookings_insert_guard ON public.bookings;
DROP FUNCTION IF EXISTS public.bookings_insert_guard();
