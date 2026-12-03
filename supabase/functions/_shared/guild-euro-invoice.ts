// @ts-nocheck — logique de guild-euro-invoice, séparée pour être testée (client et Stripe passés en paramètres).
// La facture est celle d'un abonnement Stripe « envoyer une facture » : numéro, PDF et renouvellement annuel sont gérés par
// Stripe, sur le compte de la guilde. Rien n'est activé avant le paiement (invoice.paid, ou virement constaté par un admin).
import { activateFromSubscription } from "./guild-euro-membership.ts";
import { claimSolidarity, closePreviousSession, firstPeriodDiscount, OrderError, prepareOrder, releaseSolidarity, solidarityCode } from "./guild-euro-order.ts";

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
  if (!b.name || !b.line1 || !b.postal_code || !b.city) throw new OrderError("Name and full address are required.", 400, "billing_missing");
  if (!/^[A-Z]{2}$/.test(b.country)) throw new OrderError("Invalid country.", 400, "billing_missing");
  return b;
}

export async function createInvoice(admin: any, stripeFor: (ref: string) => any, user: { id: string; email: string }, body: any) {
  const billing = billingDetails(body?.billing);
  const order = await prepareOrder(admin, user.id, body, { reserve: false });
  if (!order.plan.invoice_allowed) throw new OrderError("This plan cannot be paid by invoice.", 403);
  const stripe = stripeFor(order.guild.stripe_account_ref);
  const { data: settings } = await admin.from("guild_invoice_settings").select("footer, due_days").eq("guild_id", order.guild.id).maybeSingle();

  // La ligne d'abord : son index unique empêche deux factures pour un double clic.
  const { data: row, error } = await admin.from("guild_invoice_orders").insert({
    guild_id: order.guild.id, user_id: user.id, plan_code: order.plan.code, places: order.places,
    amount_cents: order.dueNow, currency: order.plan.currency, billing, status: "creating",
  }).select("id").single();
  if (error) {
    if (error.code === "23505") throw new OrderError("An invoice is already pending for this plan.", 409, "invoice_pending");
    throw error;
  }

  let useId: string | null = null;
  let claimed = false;
  let subscriptionId: string | null = null;
  try {
    // prepareOrder verrait notre propre ligne : le code est réservé ici, sur le même montant.
    if (order.hasSolidarity) {
      useId = (await solidarityCode(admin, order.guild.id, user.id, order.plan.code, body.solidarity_code, true)).use_id;
      await closePreviousSession(admin, stripe, useId);
      claimed = await claimSolidarity(admin, useId, { status: "used", used_at: new Date().toISOString() });
      if (!claimed) {
        throw new OrderError("This solidarity code is already in use in another payment.", 409, "solidarity_busy");
      }
    }
    const fields = [
      billing.company_number && { name: "N° d'entreprise", value: billing.company_number },
      billing.reference && { name: "Votre référence", value: billing.reference },
    ].filter(Boolean);
    const metadata = { ...order.metadata, ...(useId ? { solidarity_use_id: useId } : {}), invoice_order_id: row.id };
    const customer = await stripe.customers.create({
      name: billing.name,
      // Toujours l'adresse du compte connecté : la facture ne peut pas être envoyée à un tiers.
      email: user.email,
      address: { line1: billing.line1, postal_code: billing.postal_code, city: billing.city, country: billing.country },
      preferred_locales: ["fr"],
      invoice_settings: { ...(settings?.footer ? { footer: settings.footer } : {}), ...(fields.length ? { custom_fields: fields } : {}) },
      metadata: { guild_id: order.guild.id, user_id: user.id },
    });
    const price = await stripe.prices.create({
      currency: order.plan.currency, unit_amount: order.unitAmount,
      recurring: { interval: order.plan.billing_interval }, product_data: { name: order.productName },
    });
    const sub = await stripe.subscriptions.create({
      customer: customer.id, items: [{ price: price.id }], collection_method: "send_invoice",
      days_until_due: settings?.due_days ?? 30, metadata, ...(await firstPeriodDiscount(stripe, order)),
    });
    subscriptionId = sub.id;
    const invoiceId = typeof sub.latest_invoice === "string" ? sub.latest_invoice : sub.latest_invoice.id;
    const invoice = await stripe.invoices.finalizeInvoice(invoiceId);
    const patch = {
      status: "open", solidarity_use_id: useId, stripe_customer_id: customer.id, stripe_subscription_id: sub.id, stripe_invoice_id: invoice.id,
      invoice_number: invoice.number ?? null, hosted_invoice_url: invoice.hosted_invoice_url ?? null,
      due_at: invoice.due_date ? new Date(invoice.due_date * 1000).toISOString() : null,
    };
    const { error: saveError } = await admin.from("guild_invoice_orders").update(patch).eq("id", row.id);
    if (saveError) throw saveError;
    // L'e-mail de Stripe est un confort : la facture reste accessible depuis la guilde s'il ne part pas.
    await stripe.invoices.sendInvoice(invoice.id).catch((e: any) => console.log(`[GUILD-EURO-INVOICE] send - ${e?.message}`));
    return { order, id: row.id, number: patch.invoice_number, url: patch.hosted_invoice_url, amount_cents: order.dueNow };
  } catch (e) {
    // Rien ne doit rester à moitié fait : ni abonnement facturé, ni code consommé, ni facture bloquée.
    if (subscriptionId) await cancelAtStripe(stripe, subscriptionId).catch((x: any) => console.log(`[GUILD-EURO-INVOICE] rollback - ${x?.message}`));
    // Un code pris par un autre paiement ne nous appartient pas.
    if (claimed) await giveBackCode(admin, useId);
    else await releaseSolidarity(admin, useId);
    await admin.from("guild_invoice_orders").update({ status: "canceled" }).eq("id", row.id);
    throw e;
  }
}

async function giveBackCode(admin: any, useId: string | null) {
  if (useId) await admin.from("guild_solidarity_code_uses").delete().eq("id", useId);
}

/** Annule la facture encore ouverte et l'abonnement. Refuse si elle est déjà payée. */
async function cancelAtStripe(stripe: any, subscriptionId: string) {
  const sub = await stripe.subscriptions.retrieve(subscriptionId, { expand: ["latest_invoice"] });
  const invoice = sub.latest_invoice;
  if (invoice?.status === "paid") throw new OrderError("This invoice is already paid.", 409, "invoice_paid");
  if (invoice?.status === "open") await stripe.invoices.voidInvoice(invoice.id);
  if (sub.status !== "canceled") await stripe.subscriptions.cancel(subscriptionId, { invoice_now: false, prorate: false });
}

/** Virement reçu (admin) : la facture est marquée payée hors de Stripe, puis l'adhésion est activée sans attendre le webhook. */
export async function markInvoicePaid(admin: any, stripe: any, ref: string, order: any, adminId: string) {
  if (order.status !== "open") throw new OrderError("This invoice is not waiting for a payment.", 409);
  const current = await stripe.invoices.retrieve(order.stripe_invoice_id);
  if (current.status === "open") await stripe.invoices.pay(order.stripe_invoice_id, { paid_out_of_band: true });
  else if (current.status !== "paid") throw new OrderError("This invoice can no longer be paid.", 409);
  // Avant l'activation, qui passe la ligne à « payée » : on garde qui a constaté le virement.
  if (current.status === "open") await admin.from("guild_invoice_orders").update({ marked_paid_by: adminId }).eq("id", order.id);
  const sub = await stripe.subscriptions.retrieve(order.stripe_subscription_id);
  const result = await activateFromSubscription(admin, ref, sub, order.amount_cents, order.currency);
  if (!result) throw new OrderError("This payment could not be matched to the guild.", 409);
  return result;
}

export async function cancelInvoice(admin: any, stripe: any, order: any) {
  if (order.status !== "open") throw new OrderError("This invoice cannot be canceled.", 409);
  await cancelAtStripe(stripe, order.stripe_subscription_id);
  await admin.from("guild_invoice_orders").update({ status: "canceled" }).eq("id", order.id).eq("status", "open");
  await giveBackCode(admin, order.solidarity_use_id);
}
