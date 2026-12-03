// @ts-nocheck — logique de guild-membership-transfer, séparée pour être testée.
// Adhésion par siège payée par virement. La facture est émise par la comptabilité de la guilde ; ici, on garde la demande et
// l'adresse de facturation. Rien n'est activé avant qu'un admin confirme le virement.
import { activateFromSubscription } from "./guild-euro-membership.ts";
import { claimSolidarity, insertSeatOrder, OrderError, prepareOrder, releaseSolidarity } from "./guild-euro-order.ts";

const MAX_AWAITED = 3; // demandes en attente par personne et par guilde
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"; // sans 0/O, 1/I/L

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");

/** Coordonnées de facturation : nom et adresse obligatoires, numéro d'entreprise et référence au choix. */
export function billingDetails(raw: any) {
  const b = {
    name: text(raw?.name, 150),
    line1: text(raw?.line1, 150),
    postal_code: text(raw?.postal_code, 20),
    city: text(raw?.city, 80),
    country: text(raw?.country, 2).toUpperCase() || "BE",
    company_number: text(raw?.company_number, 40),
    reference: text(raw?.reference, 80),
  };
  if (!b.name || !b.line1 || !b.postal_code || !b.city || !/^[A-Z]{2}$/.test(b.country)) {
    throw new OrderError("Name and full address are required.", 400, "billing_missing");
  }
  return b;
}

const newReference = () =>
  `ADH-${[...crypto.getRandomValues(new Uint8Array(8))].map((b) => ALPHABET[b % ALPHABET.length]).join("")}`;

/** Une période entière à partir du jour où le virement est confirmé. */
export function transferPeriodEnd(receivedAt: string, interval: string): string {
  const d = new Date(receivedAt);
  const dayOfMonth = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + (interval === "month" ? 1 : 12));
  if (d.getUTCDate() !== dayOfMonth) d.setUTCDate(0); // 31 janvier → fin février, 29 février → 28 février
  return d.toISOString();
}

/**
 * Fin d'une commande payée une seule fois (virement, ou carte pour prolonger). Une commande qui en prolonge une autre commence à
 * la fin des sièges repris, s'ils courent encore. Rejouable : les sièges déjà repris portent la date.
 */
export async function paidPeriodEnd(admin: any, order: any, paidAt: string, interval: string): Promise<string> {
  if (order.status !== "pending" && order.current_period_end) return order.current_period_end;
  if (!order.renewed_seat_ids) return transferPeriodEnd(paidAt, interval);
  const { data: seats, error } = await admin.from("guild_membership_codes").select("order_id, valid_until").in("id", order.renewed_seat_ids);
  if (error) throw error;
  const moved = (seats ?? []).find((s: any) => s.order_id === order.id);
  if (moved) return moved.valid_until;
  const from = Math.max(Date.parse(paidAt), ...(seats ?? []).map((s: any) => Date.parse(s.valid_until)));
  return transferPeriodEnd(new Date(from).toISOString(), interval);
}

const intervalOf = async (admin: any, order: any) =>
  (await admin.from("guild_membership_plans").select("billing_interval").eq("guild_id", order.guild_id).eq("code", order.plan_code).maybeSingle())
    .data?.billing_interval ?? "year";

/** Prolongation payée une fois par carte : même activation qu'un virement, avec « paiement_… » à la place d'un abonnement Stripe. */
export async function activateSinglePayment(admin: any, ref: string, session: any) {
  const meta = session?.metadata ?? {};
  if (meta.kind !== "guild_membership" || !meta.order_id || !["paid", "no_payment_required"].includes(session.payment_status)) return null;
  const { data: order } = await admin.from("guild_seat_orders").select("*").eq("id", meta.order_id).eq("guild_id", meta.guild_id).maybeSingle();
  if (!order) return null;
  const end = await paidPeriodEnd(admin, order, new Date(session.created * 1000).toISOString(), await intervalOf(admin, order));
  const sub = {
    id: `paiement_${order.id}`, customer: session.customer ?? null, cancel_at_period_end: true,
    current_period_end: Math.floor(Date.parse(end) / 1000), metadata: meta,
  };
  return await activateFromSubscription(admin, ref, sub, session.amount_total ?? null, session.currency ?? null);
}

export async function requestTransfer(admin: any, user: { id: string; email: string }, body: any) {
  const billing = billingDetails(body?.billing);
  const { data: mine } = await admin.from("guild_seat_orders").select("id")
    .eq("guild_id", body?.guild_id).eq("ordered_by", user.id).eq("payment_method", "transfer").eq("status", "pending");
  if ((mine?.length ?? 0) >= MAX_AWAITED) throw new OrderError("Too many bank transfers already awaited.", 409, "too_many_transfers");

  const check = await prepareOrder(admin, user.id, body, { reserve: false });
  if (!check.plan.per_seat || !check.plan.transfer_allowed) throw new OrderError("This plan cannot be paid by bank transfer.", 403, "transfer_not_allowed");
  const order = check.discount ? await prepareOrder(admin, user.id, body) : check;

  const reference = newReference();
  let claimed = false;
  try {
    // Le code compte dès la demande : un virement peut mettre des semaines à arriver.
    await claimSolidarity(admin, order.solidarityUseId, { status: "used", used_at: new Date().toISOString() });
    claimed = true;
    const id = await insertSeatOrder(admin, user.id, order, { payment_method: "transfer", reference, billing: { ...billing, email: user.email } });
    const { data: settings } = await admin.from("guild_transfer_settings").select("instructions, beneficiary, iban, bic").eq("guild_id", order.guild.id).maybeSingle();
    return {
      order, id, reference, billing, amount_cents: order.dueNow, instructions: settings?.instructions ?? null,
      bank: { beneficiary: settings?.beneficiary ?? null, iban: settings?.iban ?? null, bic: settings?.bic ?? null },
    };
  } catch (e) {
    if (claimed) await giveBackCode(admin, order.solidarityUseId);
    else await releaseSolidarity(admin, order.solidarityUseId);
    throw e;
  }
}

async function giveBackCode(admin: any, useId: string | null) {
  if (useId) await admin.from("guild_solidarity_code_uses").delete().eq("id", useId);
}

/**
 * Virement confirmé par un admin. La date de réception est notée une seule fois ; si la suite échoue, confirmer à nouveau
 * reprend avec la même date. L'identifiant « virement_… » tient la place d'un abonnement Stripe : même activation que la carte.
 */
export async function confirmTransfer(admin: any, guild: any, order: any, adminId: string) {
  if (order.payment_method !== "transfer" || order.status !== "pending") throw new OrderError("This order is not waiting for a transfer.", 409, "not_awaited");
  // Compte supprimé depuis : une entité garde sa commande, une adhésion personnelle n'a plus personne à activer.
  const userId = order.ordered_by ?? (order.payer_entity_id ? adminId : null);
  if (!userId) throw new OrderError("The person who asked for this membership no longer has an account.", 409, "no_account");
  let receivedAt = order.received_at;
  if (!receivedAt) {
    receivedAt = new Date().toISOString();
    const { data: claimed } = await admin.from("guild_seat_orders").update({ received_at: receivedAt, received_by: adminId })
      .eq("id", order.id).eq("status", "pending").is("received_at", null).select("id");
    if (!claimed?.length) throw new OrderError("This order is not waiting for a transfer.", 409, "not_awaited");
  }
  const end = await paidPeriodEnd(admin, order, receivedAt, await intervalOf(admin, order));
  const sub = {
    id: `virement_${order.id}`,
    customer: null,
    cancel_at_period_end: true, // un virement ne se renouvelle jamais tout seul
    current_period_end: Math.floor(Date.parse(end) / 1000),
    metadata: {
      kind: "guild_membership", guild_id: guild.id, user_id: userId, plan_code: order.plan_code,
      account_ref: guild.stripe_account_ref, order_id: order.id,
    },
  };
  const result = await activateFromSubscription(admin, guild.stripe_account_ref, sub, order.amount_due_cents, order.currency);
  if (!result) throw new OrderError("This payment could not be matched to the guild.", 409, "not_matched");
  return result;
}

export async function cancelTransfer(admin: any, order: any) {
  const { data: canceled } = await admin.from("guild_seat_orders").update({ status: "canceled" })
    .eq("id", order.id).eq("payment_method", "transfer").eq("status", "pending").is("received_at", null).select("id");
  if (!canceled?.length) throw new OrderError("This transfer can no longer be canceled.", 409, "not_awaited");
  await giveBackCode(admin, order.solidarity_use_id);
}
