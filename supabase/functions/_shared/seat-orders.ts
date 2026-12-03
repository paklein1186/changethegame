// @ts-nocheck — partagé par guild-euro-checkout et guild-euro-membership.
// Commandes de sièges : combien de sièges, à quel prix, et ce qu'un paiement confirmé déclenche.
import { extendBeneficiaries, newCode, periodEnd, redeemCode } from "./guild-euro-membership.ts";

const MAX_SEATS = 500;

export interface SeatRequest { hasEntity: boolean; members: unknown; tiers: unknown; alreadyMember: boolean }
export type SeatQuote =
  | { ok: true; members: number; tiers: number; ownSeat: boolean; quantity: number; amountCents: number }
  | { ok: false; reason: "invalid_quantity" | "already_member" | "own_seat_needed" };

/**
 * Nombre de sièges et montant, calculés par le serveur à partir du prix d'un siège réglé par la guilde.
 * Au nom d'une entité : la personne qui commande occupe un siège « membres », sauf si elle est déjà adhérente.
 * Pour soi : son propre siège, plus des sièges offerts à d'autres si elle en ajoute.
 */
export function seatQuote(unitCents: number, r: SeatRequest): SeatQuote {
  const n = (v: unknown) => (Number.isInteger(Number(v ?? 0)) && Number(v ?? 0) >= 0 ? Number(v ?? 0) : NaN);
  const tiers = n(r.tiers);
  const members = r.hasEntity ? n(r.members) : r.alreadyMember ? 0 : 1;
  const quantity = members + tiers;
  if (!Number.isInteger(quantity) || quantity > MAX_SEATS || !(unitCents > 0)) return { ok: false, reason: "invalid_quantity" };
  if (r.hasEntity && quantity > 0 && !r.alreadyMember && members < 1) return { ok: false, reason: "own_seat_needed" };
  if (quantity < 1) return { ok: false, reason: r.hasEntity ? "invalid_quantity" : "already_member" };
  return { ok: true, members, tiers, ownSeat: !r.alreadyMember, quantity, amountCents: unitCents * quantity };
}

/**
 * Un jeton par siège, dans l'ordre « membres » puis « tiers ». Rejouable : un seul jeton par rang. Des sièges ne se créent
 * qu'au paiement d'une période : un ancien paiement rejoué ne recrée pas ceux qu'une autre commande a repris.
 */
export async function syncOrderSeats(admin: any, order: any, subscriptionId: string, end: string | null) {
  const newPeriod = order.status === "pending" || !end || !order.current_period_end || Date.parse(end) > Date.parse(order.current_period_end);
  // Pour soi-même, le siège de la personne qui paie n'a pas de jeton : elle est adhérente directement.
  const members = order.payer_entity_id ? order.seats_members : 0;
  const rows = Array.from({ length: members + order.seats_tiers }, (_, i) => ({
    guild_id: order.guild_id,
    code: newCode(),
    slot: "extra_person",
    position: i + 1,
    plan_code: order.plan_code,
    payer_user_id: order.ordered_by,
    payer_entity_type: order.payer_entity_type,
    payer_entity_id: order.payer_entity_id,
    destination: i < members ? "membres" : "tiers",
    order_id: order.id,
    stripe_subscription_id: subscriptionId,
    valid_until: end,
  }));
  if (rows.length && newPeriod) {
    const { error } = await admin
      .from("guild_membership_codes")
      .upsert(rows, { onConflict: "stripe_subscription_id,slot,position", ignoreDuplicates: true });
    if (error) throw new Error(`Seats not created: ${error.message}`);
  }
  await admin.from("guild_membership_codes").update({ valid_until: end }).eq("stripe_subscription_id", subscriptionId);
}

/**
 * Paiement confirmé (premier ou renouvellement) : commande active, sièges créés ou prolongés. Au nom d'une entité, la
 * personne qui a commandé devient référente s'il n'y en a pas, et occupe son siège. Rejouable sans effet de plus.
 * Renvoie la commande, ou null si elle n'existe pas dans cette guilde.
 */
export async function activateOrder(admin: any, guildId: string, sub: any, amountCents: number | null, currency: string | null) {
  const { data: order } = await admin
    .from("guild_seat_orders").select("*").eq("id", sub.metadata.order_id).eq("guild_id", guildId).maybeSingle();
  if (!order) return null;
  const end = periodEnd(sub);
  // Commande prolongée par une autre, ancien paiement rejoué : rien à refaire.
  if (order.status === "renewed" && end && order.current_period_end && Date.parse(end) <= Date.parse(order.current_period_end)) return order;

  // Avant de déplacer des sièges : une adhésion encore en cours garde son référent.
  if (order.payer_entity_id && order.ordered_by && order.status === "pending") {
    const { error } = await admin.rpc("referent_from_payment", {
      p_guild_id: guildId, p_entity_type: order.payer_entity_type, p_entity_id: order.payer_entity_id, p_user_id: order.ordered_by,
    });
    if (error) throw new Error(`Referent not set: ${error.message}`);
  }
  if (order.renewed_seat_ids && order.status === "pending") {
    const { error } = await admin.rpc("renew_order_seats", { p_order_id: order.id, p_subscription_id: sub.id, p_end: end });
    if (error) throw new Error(`Seats not renewed: ${error.message}`);
  } else {
    await syncOrderSeats(admin, order, sub.id, end);
  }
  if (order.ordered_by && order.own_seat_pending) {
    const { data: seat } = await admin.from("guild_membership_codes").select("code")
      .eq("order_id", order.id).eq("destination", "membres").eq("position", 1).maybeSingle();
    // Devenue adhérente entre-temps : son siège reste libre pour quelqu'un d'autre.
    if (seat) await redeemCode(admin, order.ordered_by, seat.code);
  }
  await extendBeneficiaries(admin, guildId, order.payer_entity_id ? null : order.ordered_by, sub.id, end);

  // En dernier : si une étape échoue, la commande reste en attente et Stripe rejoue tout.
  const { error } = await admin.from("guild_seat_orders").update({
    status: "active",
    own_seat_pending: false,
    current_period_end: end,
    cancel_at_period_end: Boolean(sub.cancel_at_period_end),
    amount_paid_cents: amountCents ?? order.amount_paid_cents ?? null,
    currency: currency ?? order.currency,
    stripe_customer_id: typeof sub.customer === "string" ? sub.customer : sub.customer?.id ?? null,
    stripe_subscription_id: sub.id,
  }).eq("id", order.id);
  if (error) throw new Error(`Order not updated: ${error.message}`);
  return order;
}
