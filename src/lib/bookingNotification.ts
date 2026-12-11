import { supabase } from "@/integrations/supabase/client";

/**
 * Ce qui vient d'arriver à une réservation :
 * - `requested` : le demandeur vient de la créer (prévient le prestataire et les admins de
 *   son unité, et envoie au demandeur son récapitulatif) ;
 * - `accepted`, `declined`, `completed` : le prestataire (ou un admin de son unité) a répondu
 *   (prévient le demandeur) ;
 * - `cancelled` : annulée par le demandeur (prévient le côté prestataire) ou par le
 *   prestataire (prévient le demandeur).
 */
export type BookingAction = "requested" | "accepted" | "declined" | "cancelled" | "completed";

/**
 * Annonce une action sur une réservation, appelée après l'écriture de la réservation.
 *
 * Les écrans ne rédigent plus ces notifications : la RPC `notify_booking` relit la
 * réservation, vérifie que l'appelant est la bonne partie et que le statut correspond à
 * l'action, calcule les destinataires et écrit les textes (une fois par action et par
 * destinataire). Ne lève jamais : une notification manquée ne doit pas casser l'action.
 */
export async function notifyBooking(bookingId: string, action: BookingAction): Promise<number> {
  try {
    const { data, error } = await supabase.rpc("notify_booking" as any, { p_booking_id: bookingId, p_action: action });
    if (error) {
      console.warn("[BOOKING-NOTIF] Notification not sent", action, bookingId, error.message);
      return 0;
    }
    return (data as { inserted?: number } | null)?.inserted ?? 0;
  } catch (err) {
    console.warn("[BOOKING-NOTIF] Notification not sent", action, bookingId, err);
    return 0;
  }
}
