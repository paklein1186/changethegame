-- Réservations : ce que le navigateur peut écrire.
-- Les politiques « Provider can update booking status » et « Requester can update booking »
-- (20260211144828) voulaient figer le paiement, le montant, les identifiants Stripe, le service et les
-- parties, mais comparaient chaque colonne à elle-même (payment_status IS NOT DISTINCT FROM payment_status) :
-- elles ne protégeaient rien. Un demandeur pouvait confirmer sa propre réservation ou la marquer payée, et
-- la création (« Users can create bookings ») acceptait n'importe quel statut de paiement.
--
-- Ces deux déclencheurs ne s'appliquent qu'aux écritures d'une personne connectée (auth.uid() renseigné) qui
-- n'est pas administratrice de la plateforme ; Stripe (stripe-webhook, booking-checkout) écrit avec la clé de
-- service et n'est pas concerné.
-- - Création : montant et devise viennent du service ; un service payant part « en attente de paiement »,
--   jamais confirmé ni payé ; un service sur demande (mission, événement) part en attente ; aucun identifiant
--   Stripe.
-- - Modification : paiement, montant, devise, identifiants Stripe, service et parties ne changent plus. Le
--   demandeur peut annuler et écrire ses notes ; seul le prestataire accepte, refuse ou confirme.

CREATE OR REPLACE FUNCTION public.bookings_insert_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  uid uuid := auth.uid();
  s public.services%ROWTYPE;
BEGIN
  IF uid IS NULL OR public.has_role(uid, 'admin') THEN RETURN NEW; END IF;
  SELECT * INTO s FROM public.services WHERE id = NEW.service_id;
  IF NOT FOUND OR s.is_deleted THEN
    RAISE EXCEPTION 'Service introuvable.' USING ERRCODE = 'P0001';
  END IF;
  NEW.amount := coalesce(s.price_amount, 0);
  NEW.currency := s.price_currency;
  NEW.stripe_checkout_session_id := NULL;
  NEW.stripe_payment_intent_id := NULL;
  IF coalesce(s.price_amount, 0) > 0 THEN
    NEW.payment_status := 'PENDING';
    IF upper(coalesce(NEW.status, '')) NOT IN ('PENDING', 'REQUESTED', 'PENDING_PAYMENT') THEN NEW.status := 'PENDING'; END IF;
  ELSE
    NEW.payment_status := 'NOT_REQUIRED';
  END IF;
  IF s.service_type IN ('service_mission', 'event_attendance')
     AND upper(coalesce(NEW.status, '')) NOT IN ('PENDING', 'REQUESTED', 'PENDING_PAYMENT') THEN
    NEW.status := 'PENDING';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_bookings_insert_guard ON public.bookings;
CREATE TRIGGER trg_bookings_insert_guard
  BEFORE INSERT ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.bookings_insert_guard();

CREATE OR REPLACE FUNCTION public.bookings_update_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid();
BEGIN
  IF uid IS NULL OR public.has_role(uid, 'admin') THEN RETURN NEW; END IF;
  IF NEW.payment_status IS DISTINCT FROM OLD.payment_status
     OR NEW.amount IS DISTINCT FROM OLD.amount
     OR NEW.currency IS DISTINCT FROM OLD.currency
     OR NEW.stripe_checkout_session_id IS DISTINCT FROM OLD.stripe_checkout_session_id
     OR NEW.stripe_payment_intent_id IS DISTINCT FROM OLD.stripe_payment_intent_id
     OR NEW.service_id IS DISTINCT FROM OLD.service_id
     OR NEW.requester_id IS DISTINCT FROM OLD.requester_id
     OR NEW.provider_user_id IS DISTINCT FROM OLD.provider_user_id
     OR NEW.provider_guild_id IS DISTINCT FROM OLD.provider_guild_id
     OR NEW.company_id IS DISTINCT FROM OLD.company_id THEN
    RAISE EXCEPTION 'Le paiement, le service et les parties d''une réservation ne se modifient pas ici.' USING ERRCODE = '42501';
  END IF;
  IF uid = OLD.requester_id AND uid IS DISTINCT FROM OLD.provider_user_id THEN
    IF NEW.status IS DISTINCT FROM OLD.status AND upper(coalesce(NEW.status, '')) <> 'CANCELLED' THEN
      RAISE EXCEPTION 'Seul le prestataire accepte ou confirme une réservation ; vous pouvez l''annuler.' USING ERRCODE = '42501';
    END IF;
    IF NEW.start_date_time IS DISTINCT FROM OLD.start_date_time
       OR NEW.end_date_time IS DISTINCT FROM OLD.end_date_time
       OR NEW.call_url IS DISTINCT FROM OLD.call_url THEN
      RAISE EXCEPTION 'Seul le prestataire modifie la date ou le lien de la séance.' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_bookings_update_guard ON public.bookings;
CREATE TRIGGER trg_bookings_update_guard
  BEFORE UPDATE ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.bookings_update_guard();
