import { assert, assertEquals } from "jsr:@std/assert@1";
import { activateFromSubscription, redeemCode } from "./guild-euro-membership.ts";
import { seatQuote } from "./seat-orders.ts";
import { fakeAdmin } from "./fake-admin.test-helper.ts";

const GUILD = "4964c699-4684-43a9-b508-cee21c77e24e";
const GAL = "entite-gal";
const REF = "user-referente";
const fin = (jours: number) => Math.floor(Date.now() / 1000) + jours * 86400;
const iso = (ts: number) => new Date(ts * 1000).toISOString();

function base(order: Record<string, unknown>) {
  return fakeAdmin({
    guilds: [{ id: GUILD, name: "Guilde", stripe_account_ref: "GUILD", created_by_user_id: "user-admin" }],
    guild_membership_plans: [{ guild_id: GUILD, code: "adhesion", per_seat: true, badge_codes: ["adherent"] }],
    guild_seat_orders: [{
      id: "cmd", guild_id: GUILD, plan_code: "adhesion", ordered_by: REF, payer_entity_type: "COMPANY", payer_entity_id: GAL,
      seats_members: 3, seats_tiers: 8, own_seat_pending: true, status: "pending", currency: "eur", ...order,
    }],
  }, { guild_members: ["guild_id", "user_id"] });
}
const abo = (end: number) => ({
  id: "sub_1", customer: "cus_entite", current_period_end: end, cancel_at_period_end: false,
  metadata: { kind: "guild_membership", guild_id: GUILD, user_id: REF, plan_code: "adhesion", order_id: "cmd", extra_persons: "0" },
});

Deno.test("montant : prix du siège × nombre de sièges, calculé par le serveur", () => {
  const q = seatQuote(10000, { hasEntity: true, members: 3, tiers: 8, alreadyMember: false });
  assert(q.ok && q.quantity === 11 && q.amountCents === 110000 && q.ownSeat);
  const solo = seatQuote(10000, { hasEntity: false, members: 40, tiers: 0, alreadyMember: false });
  assert(solo.ok && solo.quantity === 1 && solo.amountCents === 10000);
  const ami = seatQuote(10000, { hasEntity: false, members: 0, tiers: 1, alreadyMember: true });
  assert(ami.ok && ami.quantity === 1 && !ami.ownSeat);
});

Deno.test("sièges refusés : quantité invalide, rien à payer, ou pas de place pour la personne qui commande", () => {
  const r = (x: Record<string, unknown>) => {
    const q = seatQuote(10000, { hasEntity: true, members: 1, tiers: 0, alreadyMember: false, ...x } as any);
    return q.ok ? "ok" : q.reason;
  };
  assertEquals([r({ members: -1 }), r({ members: 1.5 }), r({ members: "x" }), r({ members: 501 }), r({ members: 0 })],
    Array(5).fill("invalid_quantity"));
  assertEquals(r({ members: 0, tiers: 8 }), "own_seat_needed");
  assertEquals(r({ members: 0, tiers: 8, alreadyMember: true }), "ok");
  assertEquals(r({ hasEntity: false, alreadyMember: true }), "already_member");
});

Deno.test("un GAL paie 3 sièges membres et 8 tiers : 11 jetons, la référente en occupe un, sans doublon", async () => {
  const db = base({});
  const end = fin(365);
  await activateFromSubscription(db, "GUILD", abo(end), 110000, "eur");
  await activateFromSubscription(db, "GUILD", abo(end), 110000, "eur"); // webhook + confirmation
  const codes = db.tables.guild_membership_codes;
  assertEquals([codes.length, codes.filter((c) => c.destination === "membres").length], [11, 3]);
  assertEquals(codes.filter((c) => c.redeemed_by_user_id).map((c) => [c.position, c.redeemed_by_user_id]), [[1, REF]]);
  assert(codes.every((c) => c.payer_entity_id === GAL && c.order_id === "cmd"));
  assertEquals(db.rpcs.map((r) => [r.name, r.args.p_user_id]), [["referent_from_payment", REF]]);
  const o = db.tables.guild_seat_orders[0];
  assertEquals([o.status, o.stripe_subscription_id, o.stripe_customer_id, o.own_seat_pending], ["active", "sub_1", "cus_entite", false]);
  // Le client Stripe de l'entité n'arrive pas sur l'adhésion personnelle.
  assertEquals(db.tables.user_guild_memberships.map((m) => [m.user_id, m.role, m.stripe_customer_id]), [[REF, "member", null]]);
  assertEquals(db.tables.notifications.filter((n) => n.type === "GUILD_MEMBERSHIP_PAYMENT").length, 1);
});

Deno.test("renouvellement : seuls les occupants en place sont prolongés", async () => {
  const db = base({});
  await activateFromSubscription(db, "GUILD", abo(fin(1)), 110000, "eur");
  assert((await redeemCode(db, "user-lieu", db.tables.guild_membership_codes[5].code)).ok);
  const end = fin(366);
  await activateFromSubscription(db, "GUILD", abo(end), 110000, "eur");
  assertEquals(db.tables.user_guild_plans.map((p) => [p.user_id, p.current_period_end]), [[REF, iso(end)], ["user-lieu", iso(end)]]);
  assertEquals(db.tables.guild_membership_codes.filter((c) => c.redeemed_by_user_id).length, 2);
});

Deno.test("référent déjà adhérent : son adhésion personnelle ne bouge pas, aucun siège occupé", async () => {
  const db = base({ own_seat_pending: false });
  db.tables.user_guild_memberships = [{ user_id: REF, guild_id: GUILD, role: "member", plan_code: "adhesion", stripe_subscription_id: "sub_perso" }];
  await activateFromSubscription(db, "GUILD", abo(fin(365)), 110000, "eur");
  assertEquals(db.tables.user_guild_memberships[0].stripe_subscription_id, "sub_perso");
  assertEquals(db.tables.guild_membership_codes.filter((c) => c.redeemed_by_user_id).length, 0);
});

Deno.test("pour soi, avec un siège offert : adhésion directe et un seul jeton, sans référent", async () => {
  const db = base({ payer_entity_type: null, payer_entity_id: null, seats_members: 1, seats_tiers: 1, own_seat_pending: false });
  await activateFromSubscription(db, "GUILD", abo(fin(365)), 20000, "eur");
  assertEquals(db.tables.user_guild_memberships.map((m) => [m.user_id, m.stripe_subscription_id]), [[REF, "sub_1"]]);
  assertEquals(db.tables.guild_membership_codes.map((c) => c.destination), ["tiers"]);
  assertEquals(await redeemCode(db, REF, db.tables.guild_membership_codes[0].code), { ok: false, reason: "own_code" });
  assertEquals(db.rpcs.length, 0);
});

Deno.test("une commande d'une autre guilde n'est pas activée", async () => {
  const db = base({ guild_id: "autre" });
  assertEquals(await activateFromSubscription(db, "GUILD", abo(fin(365)), 110000, "eur"), null);
  assertEquals((db.tables.guild_membership_codes ?? []).length, 0);
});
