import { expect, it } from "vitest";
import { dueExpiries, expiryStage, sentKey } from "../../../supabase/functions/_shared/membership-expiry";

const same = (got: unknown, want: unknown) => expect(got).toEqual(want);
const now = new Date("2027-03-01T07:00:00Z");
const inDays = (n: number) => new Date(now.getTime() + n * 86_400_000).toISOString();
const plan = (x: Record<string, unknown> = {}): any => ({
  id: "p", user_id: "u", guild_id: "g", plan_code: "adhesion", status: "active", current_period_end: inDays(6),
  cancel_at_period_end: true, stripe_subscription_id: "sub_1", stripe_customer_id: "cus", chosen_fee_credits: null, ...x,
});
const order = (x: Record<string, unknown> = {}): any => ({
  id: "o", guild_id: "g", plan_code: "adhesion", status: "active", current_period_end: inDays(6), cancel_at_period_end: true,
  stripe_subscription_id: "sub_o", payer_entity_id: "gal", seats_members: 2, seats_tiers: 3, recipient: "ref", ...x,
});
const due = (x: Record<string, unknown>) =>
  dueExpiries({ plans: [], orders: [], payers: [], sent: new Set(), intervals: new Map(), now, ...x } as any).map((e) => `${e.kind}:${e.userId}:${e.days}`);

it("paliers : un mois, une semaine, un jour, en jours du calendrier", () => {
  const at = (d: number, i = "year") => expiryStage(inDays(d), now, i);
  same([31, 30, 8, 7, 2, 1, 0.3, -1].map((d) => at(d)), [null, 30, 30, 7, 7, 1, 1, null]);
  // Fin demain soir, 40 heures plus tard : c'est bien « un jour avant ».
  same(expiryStage("2027-03-02T22:00:00Z", now, "year"), 1);
  same([at(20, "month"), at(5, "month")], [null, 7]);
});

it("seules les adhésions qui ne se renouvellent pas sont prévenues", () => {
  same(due({ plans: [plan()] }), ["own:u:7"]);
  same(due({ plans: [plan({ cancel_at_period_end: false })] }), []);
  // Adhésion reprise d'Odoo, sans abonnement ; virement ; cotisation en Coins.
  same(due({ plans: [plan({ stripe_subscription_id: null, stripe_customer_id: null, cancel_at_period_end: false })] }), ["own:u:7"]);
  same(due({ plans: [plan({ chosen_fee_credits: 50 })] }), []);
  same(due({
    plans: [plan({ stripe_subscription_id: "virement_o", stripe_customer_id: null })],
    orders: [order({ stripe_subscription_id: "virement_o", payer_entity_id: null, seats_members: 1, seats_tiers: 0, recipient: "u" })],
  }), ["own:u:7"]);
});

it("un palier déjà envoyé ne repart pas, le suivant oui", () => {
  const p = plan();
  same(due({ plans: [p], sent: new Set([sentKey("p", p.current_period_end, 7)]) }), []);
  same(due({ plans: [p], sent: new Set([sentKey("p", p.current_period_end, 30)]) }), ["own:u:7"]);
});

it("une autre adhésion à la même guilde prend la suite : pas de rappel", () => {
  same(due({ plans: [plan(), plan({ id: "p2", plan_code: "autre", current_period_end: inDays(200) })] }), []);
  same(due({ plans: [plan(), plan({ id: "p2", guild_id: "g2", current_period_end: inDays(200) })] }), ["own:u:7"]);
});

it("commande d'une entité : le référent une fois, chaque occupant pour son siège", () => {
  const seat = (user_id: string) => plan({ id: `s-${user_id}`, user_id, stripe_subscription_id: "sub_o", stripe_customer_id: null, cancel_at_period_end: false });
  same(due({ plans: [seat("ref"), seat("anna")], orders: [order()] }), ["order:ref:7", "seat:anna:7"]);
  // La commande se renouvelle : personne n'est prévenu d'une fin.
  same(due({ plans: [seat("ref"), seat("anna")], orders: [order({ cancel_at_period_end: false })] }), []);
});

it("place payée par une personne : suit l'abonnement de qui paie", () => {
  const seat = plan({ user_id: "anna", stripe_customer_id: null, cancel_at_period_end: false });
  same(due({ plans: [seat], payers: [plan({ user_id: "payeur", cancel_at_period_end: false })] }), []);
  same(due({ plans: [seat], payers: [plan({ user_id: "payeur" })] }), ["seat:anna:7"]);
});
