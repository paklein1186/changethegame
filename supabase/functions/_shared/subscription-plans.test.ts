import { assertEquals } from "jsr:@std/assert@1";
import {
  invoiceSubscriptionId, memberCouponId, parsePlanCheckoutBody, planMetadata, quotePlan, shouldDropMemberDiscount,
  subscriptionPeriodEnd, subscriptionSeats, type PlanPriceRow,
} from "./subscription-plans.ts";

const row = (over: Partial<PlanPriceRow>): PlanPriceRow => ({
  code: "PRO", name: "Pro", monthly_price_amount: "29.00", yearly_price_amount: "290.00", monthly_price_currency: "EUR",
  price_per_seat: false, min_seats: 1, member_discount_percent: "20.00", is_public: true, ...over,
});
const ORG = "0b7c2a3e-1111-4222-8333-944455556666";

Deno.test("la demande ne porte que le plan, l'intervalle et, pour Structure, les sièges et le payeur", () => {
  assertEquals(parsePlanCheckoutBody({ planCode: "pro", interval: "year", planStripePriceId: "price_x" }),
    { planCode: "PRO", interval: "year", seats: 1, payer: null });
  assertEquals(parsePlanCheckoutBody({ planCode: "TERRITORY_BUILDER" }), { planCode: "TERRITORY_BUILDER", interval: "month", seats: 1, payer: null });
  assertEquals(parsePlanCheckoutBody({ planCode: "STRUCTURE", interval: "month", seats: 4, payerType: "company", payerId: ORG }),
    { planCode: "STRUCTURE", interval: "month", seats: 4, payer: { type: "company", id: ORG } });
});

Deno.test("demandes refusées", () => {
  assertEquals(parsePlanCheckoutBody({ planCode: "CATALYST" }), { error: "invalid_plan" });
  assertEquals(parsePlanCheckoutBody({ planCode: "FREE" }), { error: "invalid_plan" });
  assertEquals(parsePlanCheckoutBody({ planCode: "PRO", interval: "week" }), { error: "invalid_interval" });
  assertEquals(parsePlanCheckoutBody({ planCode: "STRUCTURE", seats: 2.5, payerType: "company", payerId: ORG }), { error: "invalid_seats" });
  assertEquals(parsePlanCheckoutBody({ planCode: "STRUCTURE", seats: 3, payerType: "user", payerId: ORG }), { error: "invalid_payer" });
  assertEquals(parsePlanCheckoutBody({ planCode: "STRUCTURE", seats: 3, payerType: "guild", payerId: "x" }), { error: "invalid_payer" });
});

Deno.test("prix de la base, remise sociétaire de 20 %", () => {
  assertEquals(quotePlan(row({}), "month", 1, false),
    { currency: "eur", unitAmountCents: 2900, quantity: 1, discountPercent: 0, subtotalCents: 2900, totalCents: 2900 });
  assertEquals(quotePlan(row({}), "year", 1, true),
    { currency: "eur", unitAmountCents: 29000, quantity: 1, discountPercent: 20, subtotalCents: 29000, totalCents: 23200 });
  const structure = row({ code: "STRUCTURE", monthly_price_amount: 12, yearly_price_amount: 120, price_per_seat: true, min_seats: 3 });
  assertEquals(quotePlan(structure, "month", 5, true),
    { currency: "eur", unitAmountCents: 1200, quantity: 5, discountPercent: 20, subtotalCents: 6000, totalCents: 4800 });
  assertEquals(quotePlan(structure, "month", 2, false), { error: "too_few_seats" });
  // Un plan personnel ignore les sièges demandés.
  assertEquals((quotePlan(row({ code: "TERRITORY_BUILDER", monthly_price_amount: 199 }), "month", 9, false) as { quantity: number }).quantity, 1);
});

Deno.test("hors offre ou sans prix : refusé", () => {
  assertEquals(quotePlan(row({ is_public: false }), "month", 1, false), { error: "plan_not_offered" });
  assertEquals(quotePlan(row({ code: "CATALYST" }), "month", 1, false), { error: "plan_not_offered" });
  assertEquals(quotePlan(row({ yearly_price_amount: null }), "year", 1, false), { error: "price_missing" });
});

Deno.test("coupon, échéance, sièges, facture", () => {
  assertEquals(memberCouponId(20), "ctg-societaire-20");
  assertEquals(memberCouponId(12.5), "ctg-societaire-12-5");
  assertEquals(subscriptionPeriodEnd({ items: { data: [{ current_period_end: 1_800_000_000 }] } }), "2027-01-15T08:00:00.000Z");
  assertEquals(subscriptionPeriodEnd({ current_period_end: 1_800_000_000 }), "2027-01-15T08:00:00.000Z");
  assertEquals(subscriptionPeriodEnd({}), null);
  assertEquals(subscriptionSeats({ items: { data: [{ quantity: 4 }] } }), 4);
  assertEquals(subscriptionSeats({ items: { data: [] } }), null);
  assertEquals(invoiceSubscriptionId({ parent: { subscription_details: { subscription: "sub_1" } } }), "sub_1");
  assertEquals(invoiceSubscriptionId({ subscription: { id: "sub_2" } }), "sub_2");
  assertEquals(invoiceSubscriptionId({}), null);
});

Deno.test("la remise tombe seulement si le payeur n'est plus sociétaire", () => {
  assertEquals(shouldDropMemberDiscount({ found: true, member_discount: true, is_member: false }), true);
  assertEquals(shouldDropMemberDiscount({ found: true, member_discount: true, is_member: true }), false);
  assertEquals(shouldDropMemberDiscount({ found: true, member_discount: false, is_member: false }), false);
  assertEquals(shouldDropMemberDiscount({ found: false }), false);
  assertEquals(shouldDropMemberDiscount(null), false);
});

Deno.test("métadonnées", () => {
  const req = { planCode: "STRUCTURE" as const, interval: "year" as const, seats: 3, payer: { type: "guild" as const, id: ORG } };
  const quote = { currency: "eur", unitAmountCents: 12000, quantity: 3, discountPercent: 0, subtotalCents: 36000, totalCents: 36000 };
  assertEquals(planMetadata("u1", req, quote), {
    type: "plan_subscription", user_id: "u1", plan_code: "STRUCTURE", interval: "year", seats: "3",
    payer_type: "guild", payer_id: ORG, member_discount: "false",
  });
});
