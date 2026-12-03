import { beforeEach, describe, expect, it } from "vitest";
import { newSolidarityCode, normalizeSolidarityCode, solidarityCodeState } from "../solidarityCodes";
import { prepareOrder } from "../../../supabase/functions/_shared/guild-euro-order";
import { billingDetails, cancelInvoice, createInvoice, markInvoicePaid } from "../../../supabase/functions/_shared/guild-euro-invoice";
import { fakeAdmin } from "../../../supabase/functions/_shared/fake-admin.test-helper";

const GUILD = "00000000-0000-0000-0000-000000000001";
const user = { id: "commune", email: "commune@example.org" };
const billing = { name: "Commune", line1: "Rue 1", postal_code: "1000", city: "Ville", reference: "BC-12" };
const base = { guild_id: GUILD, plan_code: "acteur_public", places: 2, billing };

/** Un seul code, CODE2345 : 40 € de réduction, première année seulement sauf `onRenewals`. */
function setup(onRenewals = false) {
  const db = fakeAdmin({
    guilds: [{ id: GUILD, name: "Guilde", euro_membership_enabled: true, stripe_account_ref: "GUILD", join_policy: "OPEN" }],
    guild_membership_plans: [
      { guild_id: GUILD, code: "acteur_public", label: "Acteur public", active: true, pack_type: "acteur_public", base_amount_cents: 30000, per_extra_person_cents: 10000, included_places: 1, extra_person_plan_code: "adherent", currency: "eur", billing_interval: "year", invoice_allowed: true, badge_codes: [] },
      { guild_id: GUILD, code: "adherent", label: "Adhérent", active: true, pack_type: "adherent", base_amount_cents: 10000, per_extra_person_cents: 0, included_places: 1, currency: "eur", billing_interval: "year", invoice_allowed: false, badge_codes: [] },
    ],
    guild_invoice_settings: [{ guild_id: GUILD, footer: "IBAN de test", due_days: 45 }],
    guild_invoice_orders: [], guild_solidarity_code_uses: [], user_guild_plans: [], user_guild_memberships: [], guild_membership_codes: [],
  });
  const admin = Object.assign(db, {
    rpc: async (_fn: string, a: Record<string, unknown>): Promise<{ data: unknown; error: null }> => {
      if (a._code !== "CODE2345") return { data: [{ reason: "invalid" }], error: null };
      let use = db.tables.guild_solidarity_code_uses[0];
      if (use?.status === "used") return { data: [{ reason: "already_used" }], error: null };
      if (a._reserve && !use) db.tables.guild_solidarity_code_uses.push((use = { id: "use", status: "reserved", stripe_session_id: null }));
      return { data: [{ use_id: a._reserve ? use.id : null, amount_off_cents: 4000, on_renewals: onRenewals, reason: null }], error: null };
    },
  });
  const calls: string[] = [];
  const state = { invoice: "open", fail: "", created: {} as Record<string, any>, session: "open" };
  const step = (name: string, result: unknown) => async (...args: any[]) => {
    calls.push(name);
    state.created[name] = args;
    if (state.fail === name) throw new Error("Stripe down");
    return result;
  };
  const end = Math.floor(Date.now() / 1000) + 365 * 86400;
  const stripe = {
    coupons: { create: step("coupon", { id: "cp" }) },
    customers: { create: step("customer", { id: "cus" }) },
    prices: { create: step("price", { id: "pr" }) },
    checkout: { sessions: { retrieve: async () => ({ status: state.session }), expire: step("expire", {}) } },
    subscriptions: {
      create: step("subscription", { id: "sub", latest_invoice: "in" }),
      retrieve: async () => ({ id: "sub", status: "active", customer: "cus", current_period_end: end, metadata: state.created.subscription[0].metadata, latest_invoice: { id: "in", status: state.invoice } }),
      cancel: step("cancel", {}),
    },
    invoices: {
      finalizeInvoice: step("finalize", { id: "in", number: "F-1", hosted_invoice_url: "https://invoice", due_date: end }),
      sendInvoice: step("send", {}),
      retrieve: async () => ({ id: "in", status: state.invoice }),
      pay: async (...args: any[]) => { calls.push("pay"); state.created.pay = args; state.invoice = "paid"; },
      voidInvoice: step("void", {}),
    },
  };
  return { admin, db, stripe, calls, state, stripeFor: () => stripe };
}

describe("commande d'adhésion", () => {
  it("le code solidaire réduit la première année, ou tous les renouvellements selon son réglage", async () => {
    const first = await prepareOrder(setup().admin, user.id, { ...base, solidarity_code: "CODE2345" });
    expect([first.dueNow, first.unitAmount, first.firstDiscount]).toEqual([36000, 40000, 4000]);
    const always = await prepareOrder(setup(true).admin, user.id, { ...base, solidarity_code: "CODE2345" });
    expect([always.dueNow, always.unitAmount, always.firstDiscount]).toEqual([36000, 36000, 0]);
  });

  it("l'aperçu ne réserve pas le code, un code inconnu est refusé", async () => {
    const { admin, db } = setup();
    await prepareOrder(admin, user.id, { ...base, solidarity_code: "CODE2345" }, { reserve: false });
    expect(db.tables.guild_solidarity_code_uses).toHaveLength(0);
    await expect(prepareOrder(admin, user.id, { ...base, solidarity_code: "FAUX" })).rejects.toMatchObject({ code: "solidarity_invalid" });
  });

  it("demande nom et adresse pour la facture", () => {
    expect(() => billingDetails({ name: "Commune" })).toThrow();
    expect(billingDetails(billing)).toMatchObject({ country: "BE", reference: "BC-12" });
  });
});

describe("facture et virement", () => {
  let s: ReturnType<typeof setup>;
  beforeEach(() => { s = setup(); });
  const order = () => s.db.tables.guild_invoice_orders[0];

  it("émet une facture au compte connecté, sans activer l'adhésion", async () => {
    const r = await createInvoice(s.admin, s.stripeFor, user, { ...base, solidarity_code: "CODE2345" });
    expect(r).toMatchObject({ number: "F-1", amount_cents: 36000 });
    expect(s.state.created.customer[0]).toMatchObject({ email: user.email, name: "Commune", invoice_settings: { footer: "IBAN de test" } });
    expect(s.state.created.subscription[0]).toMatchObject({ collection_method: "send_invoice", days_until_due: 45, discounts: [{ coupon: "cp" }] });
    expect(order()).toMatchObject({ status: "open", amount_cents: 36000, solidarity_use_id: "use" });
    expect(s.db.tables.user_guild_plans).toHaveLength(0);
    // Une facture en attente bloque un second paiement de la même formule.
    await expect(prepareOrder(s.admin, user.id, base)).rejects.toMatchObject({ code: "invoice_pending" });
  });

  it("virement constaté : adhésion active, place transmise, admin noté", async () => {
    await createInvoice(s.admin, s.stripeFor, user, base);
    await markInvoicePaid(s.admin, s.stripe, "GUILD", order(), "admin");
    expect(s.state.created.pay[1]).toEqual({ paid_out_of_band: true });
    expect(order()).toMatchObject({ status: "paid", marked_paid_by: "admin" });
    expect(s.db.tables.user_guild_plans[0]).toMatchObject({ plan_code: "acteur_public", status: "active" });
    expect(s.db.tables.guild_membership_codes.map((c) => c.plan_code)).toEqual(["adherent"]);
    await expect(cancelInvoice(s.admin, s.stripe, order())).rejects.toThrow();
  });

  it("annuler rend le code solidaire et arrête l'abonnement, sauf si la facture vient d'être payée", async () => {
    await createInvoice(s.admin, s.stripeFor, user, { ...base, solidarity_code: "CODE2345" });
    s.state.invoice = "paid";
    await expect(cancelInvoice(s.admin, s.stripe, order())).rejects.toMatchObject({ code: "invoice_paid" });
    expect(order().status).toBe("open");
    s.state.invoice = "open";
    await cancelInvoice(s.admin, s.stripe, order());
    expect(s.calls.slice(-2)).toEqual(["void", "cancel"]);
    expect(order().status).toBe("canceled");
    expect(s.db.tables.guild_solidarity_code_uses).toHaveLength(0);
  });

  it("un échec chez Stripe ne laisse ni abonnement, ni code consommé, ni facture bloquée", async () => {
    s.state.fail = "finalize";
    await expect(createInvoice(s.admin, s.stripeFor, user, { ...base, solidarity_code: "CODE2345" })).rejects.toThrow("Stripe down");
    expect(s.calls).toContain("cancel");
    expect(order().status).toBe("canceled");
    expect(s.db.tables.guild_solidarity_code_uses).toHaveLength(0);
  });

  it("un code déjà payé par carte ne sert pas une seconde fois", async () => {
    s.db.tables.guild_solidarity_code_uses.push({ id: "use", status: "reserved", stripe_session_id: "cs" });
    s.state.session = "complete";
    await expect(createInvoice(s.admin, s.stripeFor, user, { ...base, solidarity_code: "CODE2345" })).rejects.toMatchObject({ code: "solidarity_already_used" });
    expect(s.db.tables.guild_solidarity_code_uses[0].stripe_session_id).toBe("cs");
    expect(s.calls).not.toContain("subscription");
  });

  it("refuse une formule qui ne se paie pas sur facture", async () => {
    await expect(createInvoice(s.admin, s.stripeFor, user, { guild_id: GUILD, plan_code: "adherent", billing })).rejects.toMatchObject({ status: 403 });
  });
});

describe("codes solidaires", () => {
  it("propose un code accepté par la base et lit ce qui est recopié", () => {
    expect(newSolidarityCode()).toMatch(/^[2-9A-Z]{10}$/);
    expect(normalizeSolidarityCode(" code-23 45 ")).toBe("CODE2345");
  });

  it("dit pourquoi un code ne marche plus", () => {
    const code = { active: true, expires_at: null as string | null, max_uses: 2 };
    expect(solidarityCodeState(code, 1)).toBe("active");
    expect(solidarityCodeState(code, 2)).toBe("exhausted");
    expect(solidarityCodeState({ ...code, expires_at: "2020-01-01" }, 0)).toBe("expired");
    expect(solidarityCodeState({ ...code, active: false }, 0)).toBe("suspended");
  });
});
