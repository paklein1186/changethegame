import type { TFunction } from "i18next";
import { supabase } from "@/integrations/supabase/client";

/**
 * Tells the requester that the provider accepted, declined, cancelled or updated their booking. Shared by the
 * provider's list (/me/bookings) and the booking page the request notification opens (/bookings/:id).
 * The email follows from the notification (database trigger trg_send_notification_email).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function notifyRequesterOfStatus(booking: any, status: string, t: TFunction) {
  const svc = booking.services as any;
  const startFmt = booking.start_date_time ? new Date(booking.start_date_time).toLocaleString() : "";
  const endFmt = booking.end_date_time ? new Date(booking.end_date_time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
  const timeLine = startFmt ? `📅 ${startFmt}${endFmt ? ` – ${endFmt}` : ""}` : "";
  const priceLine = booking.amount && Number(booking.amount) > 0 ? `💰 ${booking.currency || "€"}${booking.amount}` : "";
  const bodyText = status === "ACCEPTED" || status === "CONFIRMED"
    ? `Your session "${svc?.title || "a service"}" has been accepted! ${timeLine} ${priceLine}`.trim()
    : status === "DECLINED" || status === "CANCELLED"
    ? `Your booking for "${svc?.title || "a service"}" has been ${status.toLowerCase()}.`
    : `Your booking for "${svc?.title || "a service"}" has been updated.`;
  const { error: notifErr } = await supabase.from("notifications").insert({
    user_id: booking.requester_id,
    type: status === "ACCEPTED" || status === "CONFIRMED" ? "BOOKING_CONFIRMED" : status === "DECLINED" || status === "CANCELLED" ? "BOOKING_CANCELLED" : "BOOKING_UPDATED",
    title: status === "ACCEPTED" || status === "CONFIRMED" ? t("bookingNotify.accepted") : status === "DECLINED" ? t("bookingNotify.declined") : status === "CANCELLED" ? t("uiMyBookings.bookingCancelled") : `Booking ${status.toLowerCase()}`,
    body: bodyText,
    related_entity_type: "BOOKING",
    related_entity_id: booking.id,
    deep_link_url: `/bookings/${booking.id}`,
    data: { bookingId: booking.id, serviceTitle: svc?.title, startDateTime: booking.start_date_time, endDateTime: booking.end_date_time, amount: booking.amount, currency: booking.currency, callUrl: booking.call_url } as any,
  });
  if (notifErr) console.error("[BOOKING-NOTIF] Insert failed:", notifErr.message);
  // Email is triggered automatically by DB trigger trg_send_notification_email
}
