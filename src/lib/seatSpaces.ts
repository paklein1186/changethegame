/** Siège et commande tels que seat_spaces les renvoie. `code` : seulement pour qui gère le siège, et s'il est libre. */
export interface SeatRow {
  id: string; destination: "membres" | "tiers" | null; since: string | null; code: string | null;
  occupant_id: string | null; occupant_name: string | null; occupant_entity: string | null;
}
export interface SeatOrder {
  key: string; order_id: string | null; plan_code: string; ends: string | null; status: string | null; renews: boolean; has_billing: boolean; label: string | null;
  /** Vide si la commande ne se prolonge plus : formule retirée de la vente, ou sièges offerts en son nom. */
  plan: { code: string; billing_interval: string; base_amount_cents: number; currency: string; transfer_allowed: boolean } | null;
  seats: SeatRow[];
}

/** Même délai que le serveur (RENEW_DAYS, guild-euro-order.ts). */
export const RENEW_DAYS = 90;

/**
 * Prolonger cette commande ? « open » : oui, avant sa fin ; « ended » : oui, elle est finie ; « no » : pas maintenant,
 * ou elle se renouvelle seule. Le serveur revérifie.
 */
export function orderRenewal(o: Pick<SeatOrder, "order_id" | "ends" | "renews" | "plan">, now = Date.now()): "open" | "ended" | "over" | "no" {
  const end = o.ends ? Date.parse(o.ends) : null;
  const possible = !!o.order_id && !!o.plan && !o.renews;
  if (end !== null && end <= now) return possible ? "ended" : "over";
  return possible && end !== null && end - now <= RENEW_DAYS * 86_400_000 ? "open" : "no";
}
