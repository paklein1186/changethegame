import { beforeEach, describe, expect, it } from "vitest";
import { newSolidarityCode, normalizeSolidarityCode, solidarityCodeState } from "../solidarityCodes";
import { prepareOrder, stripeDiscount } from "../../../supabase/functions/_shared/guild-euro-order";
import { billingDetails, cancelTransfer, confirmTransfer, requestTransfer, transferPeriodEnd } from "../../../supabase/functions/_shared/membership-transfer";
import { fakeAdmin } from "../../../supabase/functions/_shared/fake-admin.test-helper";

const GUILD = "00000000-0000-0000-0000-000000000001";
const COMMUNE = "00000000-0000-0000-0000-000000000002";
const guild = { id: GUILD, name: "Guilde", euro_membership_enabled: true, stripe_account_ref: "GUILD", join_policy: "OPEN" };
const user = { id: "referente", email: "commune@example.org" };
const billing = { name: "Commune", line1: "Rue 1", postal_code: "1000", city: "Ville", reference: "BC-12" };
const seul = { guild_id: GUILD, plan_code: "adhesion" };
const commune = { ...seul, entity_type: "COMPANY", entity_id: COMMUNE, seats_members: 2, seats_tiers: 3 };

/** Un seul code, CODE2345 : 40 € de réduction, première année seulement sauf `onRenewals`. */
function setup(onRenewals = false, canOrder = "ok") {
  const plan = { guild_id: GUILD, active: true, currency: "eur", billing_interval: "year", per_extra_person_cents: 5000, per_small_place_cents: 0, per_large_place_cents: 0, badge_codes: [] as string[] };
  const db = fakeAdmin({
    guilds: [guild],
    guild_membership_plans: [
      { ...plan, code: "adhesion", label: "Adhésion", per_seat: true, transfer_allowed: true, base_amount_cents: 10000 },
      { ...plan, code: "ancienne", label: "Ancienne", per_seat: false, transfer_allowed: false, base_amount_cents: 6000 },
    ],
    guild_transfer_settings: [{ guild_id: GUILD, instructions: "Compte de test" }],
    guild_seat_orders: [], guild_solidarity_code_uses: [], user_guild_plans: [], user_guild_memberships: [], guild_membership_codes: [],
  }, { guild_members: ["guild_id", "user_id"] });
  const admin = Object.assign(db, {
    rpc: async (fn: string, a: Record<string, unknown>): Promise<{ data: unknown; error: null }> => {
      if (fn === "can_order_seats") return { data: canOrder, error: null };
      if (fn !== "use_solidarity_code") return { data: null, error: null };
      if (a._code !== "CODE2345") return { data: [{ reason: "invalid" }], error: null };
      let use = db.tables.guild_solidarity_code_uses[0];
      if (use?.status === "used") return { data: [{ reason: "already_used" }], error: null };
      if (a._reserve && !use) db.tables.guild_solidarity_code_uses.push((use = { id: "use", status: "reserved", stripe_session_id: null }));
      return { data: [{ use_id: a._reserve ? use.id : null, amount_off_cents: 4000, on_renewals: onRenewals, reason: null }], error: null };
    },
  });
  return { admin, db };
}

describe("commande d'adhésion", () => {
  it("le code solidaire réduit le paiement entier, la première année ou toujours selon son réglage", async () => {
    const coupons: any[] = [];
    const stripe = { coupons: { create: async (c: any) => { coupons.push(c); return { id: "cp" }; } } };
    const first = await prepareOrder(setup().admin, user.id, { ...commune, solidarity_code: "CODE2345" });
    expect([first.amount, first.dueNow, first.renewal]).toEqual([50000, 46000, 50000]);
    expect(await stripeDiscount(stripe, first)).toEqual({ discounts: [{ coupon: "cp" }] });
    const always = await prepareOrder(setup(true).admin, user.id, { ...commune, solidarity_code: "CODE2345" });
    expect([always.dueNow, always.renewal]).toEqual([46000, 46000]);
    await stripeDiscount(stripe, always);
    expect(coupons.map((c) => [c.amount_off, c.duration])).toEqual([[4000, "once"], [4000, "forever"]]);
    expect(await stripeDiscount(stripe, await prepareOrder(setup().admin, user.id, seul))).toEqual({});
  });

  it("une entité qui a déjà un référent ou des sièges ne se paie pas une seconde fois", async () => {
    for (const code of ["referent_exists", "has_seats"]) {
      await expect(prepareOrder(setup(false, code).admin, user.id, commune)).rejects.toMatchObject({ code, status: 409 });
      // L'adhésion individuelle reste possible.
      expect((await prepareOrder(setup(false, code).admin, user.id, seul)).amount).toBe(10000);
    }
  });

  it("l'aperçu ne réserve pas le code, un code inconnu est refusé", async () => {
    const { admin, db } = setup();
    await prepareOrder(admin, user.id, { ...seul, solidarity_code: "CODE2345" }, { reserve: false });
    expect(db.tables.guild_solidarity_code_uses).toHaveLength(0);
    await expect(prepareOrder(admin, user.id, { ...seul, solidarity_code: "FAUX" })).rejects.toMatchObject({ code: "solidarity_invalid" });
  });

  it("les anciennes formules gardent leur calcul", async () => {
    const o = await prepareOrder(setup().admin, user.id, { guild_id: GUILD, plan_code: "ancienne", extra_persons: 2 });
    expect([o.amount, o.seats, o.metadata.extra_persons]).toEqual([16000, null, "2"]);
    await expect(prepareOrder(setup().admin, user.id, { guild_id: GUILD, plan_code: "ancienne", extra_persons: -1 })).rejects.toThrow();
  });
});

describe("paiement par virement", () => {
  let s: ReturnType<typeof setup>;
  beforeEach(() => { s = setup(); });
  const order = () => s.db.tables.guild_seat_orders[0];

  it("demande nom et adresse", () => {
    expect(() => billingDetails({ name: "Commune" })).toThrow();
    expect(billingDetails(billing)).toMatchObject({ country: "BE", reference: "BC-12" });
  });

  it("enregistre la demande sans rien activer, et bloque un second paiement", async () => {
    const r = await requestTransfer(s.admin, user, { ...commune, billing, solidarity_code: "CODE2345" });
    expect(r).toMatchObject({ amount_cents: 46000, instructions: "Compte de test" });
    expect(r.reference).toMatch(/^ADH-[2-9A-Z]{8}$/);
    expect(order()).toMatchObject({ status: "pending", payment_method: "transfer", amount_due_cents: 46000, solidarity_use_id: "use", billing: { name: "Commune", email: user.email } });
    expect(s.db.tables.guild_solidarity_code_uses[0].status).toBe("used");
    expect([s.db.tables.user_guild_plans.length, s.db.tables.guild_membership_codes.length]).toEqual([0, 0]);
    await expect(prepareOrder(s.admin, "autre", commune)).rejects.toMatchObject({ code: "transfer_pending" });
    // Sa propre adhésion reste possible : ce n'est pas le même payeur.
    await expect(prepareOrder(s.admin, user.id, seul)).resolves.toMatchObject({ dueNow: 10000 });
  });

  it("virement confirmé : sièges créés, siège de la personne attribué, un an à partir de ce jour", async () => {
    await requestTransfer(s.admin, user, { ...commune, billing });
    await confirmTransfer(s.admin, guild, { ...order() }, "admin");
    expect(order()).toMatchObject({ status: "active", received_by: "admin", cancel_at_period_end: true, stripe_customer_id: null, amount_paid_cents: 50000 });
    const end = transferPeriodEnd(order().received_at, "year");
    expect(Math.abs(Date.parse(order().current_period_end) - Date.parse(end))).toBeLessThan(1000);
    expect(s.db.tables.guild_membership_codes.map((c) => c.destination)).toEqual(["membres", "membres", "tiers", "tiers", "tiers"]);
    expect(s.db.tables.user_guild_plans).toMatchObject([{ user_id: user.id, plan_code: "adhesion", status: "active" }]);
    await expect(confirmTransfer(s.admin, guild, { ...order() }, "admin")).rejects.toMatchObject({ code: "not_awaited" });
    await expect(cancelTransfer(s.admin, order())).rejects.toMatchObject({ code: "not_awaited" });
  });

  it("une confirmation interrompue reprend avec la même date", async () => {
    await requestTransfer(s.admin, user, { ...seul, billing });
    order().received_at = "2027-01-31T10:00:00.000Z";
    await confirmTransfer(s.admin, guild, { ...order() }, "admin");
    expect(order().current_period_end).toBe("2028-01-31T10:00:00.000Z");
    expect(s.db.tables.user_guild_plans).toMatchObject([{ user_id: user.id, status: "active" }]);
  });

  it("annuler rend le code solidaire", async () => {
    await requestTransfer(s.admin, user, { ...seul, billing, solidarity_code: "CODE2345" });
    await cancelTransfer(s.admin, { ...order() });
    expect([order().status, s.db.tables.guild_solidarity_code_uses.length]).toEqual(["canceled", 0]);
  });

  it("refuse une formule sans virement, un code pris par un paiement en cours, et trop de demandes", async () => {
    await expect(requestTransfer(s.admin, user, { guild_id: GUILD, plan_code: "ancienne", billing })).rejects.toMatchObject({ code: "transfer_not_allowed" });
    s.db.tables.guild_solidarity_code_uses.push({ id: "use", status: "reserved", stripe_session_id: "cs" });
    await expect(requestTransfer(s.admin, user, { ...seul, billing, solidarity_code: "CODE2345" })).rejects.toMatchObject({ code: "solidarity_busy" });
    expect([s.db.tables.guild_seat_orders.length, s.db.tables.guild_solidarity_code_uses.length]).toEqual([0, 1]);
    for (let i = 0; i < 3; i++) s.db.tables.guild_seat_orders.push({ guild_id: GUILD, ordered_by: user.id, payment_method: "transfer", status: "pending", plan_code: "x" });
    await expect(requestTransfer(s.admin, user, { ...seul, billing })).rejects.toMatchObject({ code: "too_many_transfers" });
  });

  it("fin de période : même jour l'année ou le mois suivant", () => {
    expect(transferPeriodEnd("2028-02-29T10:00:00Z", "year")).toBe("2029-02-28T10:00:00.000Z");
    expect(transferPeriodEnd("2027-01-31T10:00:00Z", "month")).toBe("2027-02-28T10:00:00.000Z");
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
