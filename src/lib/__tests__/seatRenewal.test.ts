import { beforeEach, expect, it } from "vitest";
import { orderRenewal } from "../seatSpaces";
import { prepareOrder, stripeDiscount } from "../../../supabase/functions/_shared/guild-euro-order";
import { activateSinglePayment, confirmTransfer, paidPeriodEnd, requestTransfer, transferPeriodEnd } from "../../../supabase/functions/_shared/membership-transfer";
import { activateOrder } from "../../../supabase/functions/_shared/seat-orders";
import { fakeAdmin } from "../../../supabase/functions/_shared/fake-admin.test-helper";

const GUILD = "00000000-0000-0000-0000-000000000001";
const GAL = "00000000-0000-0000-0000-000000000002";
const OLD = "00000000-0000-0000-0000-000000000003";
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
const guild = { id: GUILD, name: "Guilde", euro_membership_enabled: true, stripe_account_ref: "GUILD", join_policy: "OPEN" };
const body = { guild_id: GUILD, plan_code: "adhesion", renews_order_id: OLD };

/** Une commande d'entité : deux sièges « membres », un siège « tiers ». */
function setup(end: string, { manager = "ref", old = {} }: { manager?: string; old?: Record<string, unknown> } = {}) {
  const db = fakeAdmin({
    guilds: [guild],
    guild_membership_plans: [{ guild_id: GUILD, code: "adhesion", label: "Adhésion", active: true, per_seat: true, transfer_allowed: true, base_amount_cents: 10000, currency: "eur", billing_interval: "year", badge_codes: [] }],
    guild_seat_orders: [{
      id: OLD, guild_id: GUILD, ordered_by: "ref", payer_entity_type: "COMPANY", payer_entity_id: GAL, plan_code: "adhesion", status: "active",
      stripe_subscription_id: "sub_old", cancel_at_period_end: true, current_period_end: end, seats_members: 2, seats_tiers: 1, renewed_seat_ids: null, ...old,
    }],
    guild_membership_codes: ["membres", "membres", "tiers"].map((destination, i) => ({
      id: `s${i}`, guild_id: GUILD, order_id: OLD, destination, valid_until: end, revoked_at: null as string | null, stripe_subscription_id: "sub_old", position: i + 1, slot: "extra_person", code: `C${i}`,
    })),
    guild_transfer_settings: [{ guild_id: GUILD, instructions: "Test" }], user_guild_plans: [], user_guild_memberships: [], guild_solidarity_code_uses: [],
  }, { guild_members: ["guild_id", "user_id"] });
  const calls: string[] = [];
  const admin = Object.assign(db, {
    rpc: async (fn: string, a: Record<string, any>): Promise<{ data: unknown; error: null }> => {
      calls.push(fn);
      if (fn === "manages_entity_orders") return { data: a.p_user_id === manager, error: null };
      if (fn === "renew_order_seats") { // comme la base : les sièges changent de commande, l'ancienne est « renewed »
        const o = db.tables.guild_seat_orders.find((x) => x.id === a.p_order_id)!;
        for (const s of db.tables.guild_membership_codes) if (o.renewed_seat_ids.includes(s.id)) Object.assign(s, { order_id: o.id, stripe_subscription_id: a.p_subscription_id, valid_until: a.p_end });
        db.tables.guild_seat_orders.find((x) => x.id === o.renews_order_id)!.status = "renewed";
      }
      return { data: null, error: null };
    },
  });
  return { admin, calls, orders: db.tables.guild_seat_orders, seats: db.tables.guild_membership_codes };
}
const order = (s: ReturnType<typeof setup>) => s.orders.find((o) => o.id !== OLD)!;
let end: string;
beforeEach(() => { end = inDays(20); });

it("le montant suit les sièges choisis, l'entité vient de l'ancienne commande", async () => {
  const s = setup(end);
  const all = await prepareOrder(s.admin, "ref", { ...body, entity_type: "GUILD", entity_id: GUILD });
  expect([all.amount, all.entity, all.seats.ownSeat, all.renews?.running]).toEqual([30000, { type: "COMPANY", id: GAL }, false, true]);
  const some = await prepareOrder(s.admin, "ref", { ...body, seat_ids: ["s0", "s2", "autre"] });
  expect([some.amount, some.seats.members, some.seats.tiers, some.renews?.seatIds]).toEqual([20000, 1, 1, ["s0", "s2"]]);
  expect((await prepareOrder(setup(inDays(-3)).admin, "ref", body)).renews?.running).toBe(false);
});

it("refuse une autre personne, un renouvellement automatique, trop tôt, ou aucun siège", async () => {
  await expect(prepareOrder(setup(end).admin, "autre", body)).rejects.toMatchObject({ status: 404 });
  await expect(prepareOrder(setup(end, { old: { status: "pending" } }).admin, "ref", body)).rejects.toMatchObject({ status: 404 });
  await expect(prepareOrder(setup(end, { old: { payer_entity_id: null } }).admin, "ref", body)).rejects.toMatchObject({ status: 404 });
  await expect(prepareOrder(setup(end, { old: { cancel_at_period_end: false } }).admin, "ref", body)).rejects.toMatchObject({ code: "renews_automatically" });
  await expect(prepareOrder(setup(inDays(120)).admin, "ref", body)).rejects.toMatchObject({ code: "too_early" });
  await expect(prepareOrder(setup(end).admin, "ref", { ...body, seat_ids: [] })).rejects.toMatchObject({ code: "nothing_to_renew" });
});

it("virement avant la fin : mêmes sièges, une année de plus à partir de la fin", async () => {
  const s = setup(end);
  await requestTransfer(s.admin, { id: "ref", email: "ref@example.org" }, { ...body, billing: { name: "GAL", line1: "Rue 1", postal_code: "1000", city: "Ville" } });
  expect(order(s)).toMatchObject({ status: "pending", renews_order_id: OLD, renewed_seat_ids: ["s0", "s1", "s2"] });
  await confirmTransfer(s.admin, guild, { ...order(s) }, "admin");
  expect(Date.parse(order(s).current_period_end) - Date.parse(transferPeriodEnd(end, "year"))).toBeGreaterThan(-1001);
  expect(Date.parse(order(s).current_period_end) - Date.parse(transferPeriodEnd(end, "year"))).toBeLessThan(1);
  expect(s.seats.map((x) => [x.id, x.code, x.order_id === order(s).id])).toEqual([["s0", "C0", true], ["s1", "C1", true], ["s2", "C2", true]]);
  expect(s.orders[0].status).toBe("renewed");
  // Le référent est vérifié avant de déplacer les sièges.
  expect(s.calls.indexOf("referent_from_payment")).toBeLessThan(s.calls.indexOf("renew_order_seats"));
});

it("carte avant la fin : activée une fois payée, et rejouée sans rien ajouter", async () => {
  const s = setup(end);
  s.orders.push({ ...s.orders[0], id: "new", status: "pending", stripe_subscription_id: null, current_period_end: null, renews_order_id: OLD, renewed_seat_ids: ["s0", "s2"], seats_members: 1, seats_tiers: 1 });
  const session = { payment_status: "unpaid", created: Date.now() / 1000, customer: "cus", amount_total: 20000, currency: "eur", metadata: { kind: "guild_membership", order_id: "new", guild_id: GUILD, user_id: "ref", plan_code: "adhesion" } };
  expect(await activateSinglePayment(s.admin, "GUILD", session)).toBeNull();
  expect(order(s).status).toBe("pending");
  await activateSinglePayment(s.admin, "GUILD", { ...session, payment_status: "paid" });
  const paid = { ...order(s) };
  expect(paid).toMatchObject({ status: "active", stripe_subscription_id: "paiement_new", cancel_at_period_end: true, stripe_customer_id: "cus", amount_paid_cents: 20000 });
  await activateSinglePayment(s.admin, "GUILD", { ...session, payment_status: "paid" });
  expect([order(s).current_period_end, s.seats.length]).toEqual([paid.current_period_end, 3]);
  // Siège non repris : il reste à l'ancienne commande, jusqu'à sa fin.
  expect(s.seats[1]).toMatchObject({ order_id: OLD, valid_until: end });
});

it("l'ancien paiement rejoué ne recrée pas de sièges", async () => {
  const s = setup(end, { old: { status: "renewed" } });
  s.seats.length = 0;
  const sub = { id: "sub_old", current_period_end: Math.floor(Date.parse(end) / 1000), metadata: { order_id: OLD } };
  await activateOrder(s.admin, GUILD, sub, 30000, "eur");
  expect([s.seats.length, s.orders[0].status]).toEqual([0, "renewed"]);
});

it("une activation interrompue garde la même fin ; après la fin, la période part du paiement", async () => {
  const s = setup(end);
  const o = { id: "new", status: "pending", current_period_end: null as string | null, renewed_seat_ids: ["s0"] };
  Object.assign(s.seats[0], { order_id: "new", valid_until: "2030-01-01T00:00:00.000Z" });
  expect(await paidPeriodEnd(s.admin, o, inDays(0), "year")).toBe("2030-01-01T00:00:00.000Z");
  const late = setup("2027-01-01T00:00:00.000Z");
  expect(await paidPeriodEnd(late.admin, o, "2027-02-01T00:00:00.000Z", "year")).toBe("2028-02-01T00:00:00.000Z");
});

it("une réduction sur un paiement unique ne vaut qu'une fois", async () => {
  const coupons: any[] = [];
  const stripe = { coupons: { create: async (c: any) => { coupons.push(c.duration); return { id: "cp" }; } } };
  const reduced = { discount: { cents: 100, onRenewals: true }, plan: { currency: "eur" } };
  await stripeDiscount(stripe, reduced, true);
  await stripeDiscount(stripe, reduced);
  expect(coupons).toEqual(["once", "forever"]);
});

it("le bouton « Prolonger » suit la même règle que le serveur", () => {
  const o = { order_id: "o", renews: false, ends: inDays(20), plan: {} as any };
  expect([orderRenewal(o), orderRenewal({ ...o, ends: inDays(120) }), orderRenewal({ ...o, renews: true }), orderRenewal({ ...o, ends: inDays(-2) }), orderRenewal({ ...o, plan: null, ends: inDays(-2) })])
    .toEqual(["open", "no", "no", "ended", "over"]);
});
