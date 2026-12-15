import { describe, expect, it } from "vitest";
import {
  isInsufficientCredits, kindState, planFeatures, planLimitErrorKind, planNameKey, planPrice, visiblePlans, yearlyFreeMonths,
  type PlanRow, type PlanUsage,
} from "../subscriptionPlans";

const plan = (over: Partial<PlanRow>): PlanRow => ({
  id: "p", code: "PRO", name: "Pro", monthly_price_amount: "29.00", yearly_price_amount: "290.00", monthly_price_currency: "EUR",
  price_per_seat: false, min_seats: 1, member_discount_percent: "20.00", is_public: true, free_quests_per_week: 10,
  max_guilds_created: null, max_courses: null, monthly_included_credits: 200, commission_discount_percentage: 20,
  monthly_agent_interactions: 0, ...over,
});

const usage = (over: Partial<PlanUsage> = {}, quest = { used: 2, limit: 2 as number | null, extra_available: 0, cost: 10 }): PlanUsage => ({
  plan: plan({ code: "FREE", monthly_price_amount: 0, yearly_price_amount: null }), source: "free", valid_until: null,
  billing_interval: null, member_discount: false, has_stripe_subscription: false, seat_entity: null, limits_waived: false,
  is_superadmin: false, grace_days_left: 0, is_cooperative_member: false, credits_balance: 20, week_start: "2026-12-14",
  usage: { quest, guild: { used: 0, limit: 1, extra_available: 0, cost: 5 }, course: { used: 1, limit: 1, extra_available: 1, cost: 8 } },
  ...over,
});

describe("plans d'abonnement", () => {
  it("prix mensuel, annuel et sociétaire", () => {
    expect(planPrice(plan({}), "month")).toEqual({ unit: 29, quantity: 1, total: 29, memberTotal: 23.2, discountPercent: 20 });
    expect(planPrice(plan({}), "year")).toEqual({ unit: 290, quantity: 1, total: 290, memberTotal: 232, discountPercent: 20 });
    expect(planPrice(plan({ code: "FREE", monthly_price_amount: 0 }), "month")).toBeNull();
  });

  it("Structure : prix par siège, 3 sièges au moins", () => {
    const structure = plan({ code: "STRUCTURE", monthly_price_amount: 12, yearly_price_amount: 120, price_per_seat: true, min_seats: 3 });
    expect(planPrice(structure, "month", 1)).toMatchObject({ unit: 12, quantity: 3, total: 36, memberTotal: 28.8 });
    expect(planPrice(structure, "year", 5)).toMatchObject({ unit: 120, quantity: 5, total: 600, memberTotal: 480 });
  });

  it("deux mois offerts sur l'année", () => {
    expect(yearlyFreeMonths(plan({}))).toBe(2);
    expect(yearlyFreeMonths(plan({ monthly_price_amount: 199, yearly_price_amount: 1990 }))).toBe(2);
    expect(yearlyFreeMonths(plan({ yearly_price_amount: null }))).toBe(0);
  });

  it("limites : ce qui reste, et quand la création se paie", () => {
    expect(kindState(usage(), "quest")).toEqual({ remaining: 0, reached: true, cost: 10 });
    expect(kindState(usage(), "guild")).toEqual({ remaining: 1, reached: false, cost: 5 });
    // Un droit déjà acheté couvre la prochaine création.
    expect(kindState(usage(), "course")).toEqual({ remaining: 0, reached: false, cost: 8 });
    expect(kindState(usage({ limits_waived: true }), "quest")).toMatchObject({ remaining: Infinity, reached: false });
    expect(kindState(usage({}, { used: 9, limit: null, extra_available: 0, cost: 10 }), "quest").reached).toBe(false);
    expect(kindState(null, "quest").reached).toBe(false);
  });

  it("refus de la base", () => {
    expect(planLimitErrorKind({ message: "plan_limit_reached", details: "guild" })).toBe("guild");
    expect(planLimitErrorKind({ message: "plan_limit_reached", details: null })).toBe("quest");
    expect(planLimitErrorKind({ message: "new row violates row-level security policy" })).toBeNull();
    expect(planLimitErrorKind(null)).toBeNull();
    expect(isInsufficientCredits({ message: "insufficient_credits" })).toBe(true);
  });

  it("noms traduits pour l'offre, nom de la base pour un ancien plan", () => {
    expect(planNameKey("TERRITORY_BUILDER")).toBe("plansOffer.names.TERRITORY_BUILDER");
    expect(planNameKey("CATALYST")).toBeNull();
  });

  it("l'offre dans l'ordre, et l'ancien plan de la personne seulement", () => {
    const rows = ["TERRITORY_BUILDER", "CATALYST", "FREE", "STRUCTURE", "PRO", "CREATOR"].map((code) => ({
      code, is_public: !["CATALYST", "CREATOR"].includes(code),
    }));
    expect(visiblePlans(rows, "FREE").map((p) => p.code)).toEqual(["FREE", "PRO", "STRUCTURE", "TERRITORY_BUILDER"]);
    expect(visiblePlans(rows, "CATALYST").map((p) => p.code)).toEqual(["FREE", "PRO", "STRUCTURE", "TERRITORY_BUILDER", "CATALYST"]);
  });

  it("ce que montre chaque carte", () => {
    const free = plan({ code: "FREE", free_quests_per_week: 2, max_guilds_created: 1, max_courses: 1, monthly_included_credits: 20 });
    expect(planFeatures(free).map((f) => f.key)).toEqual([
      "servicesUnlimited", "guildsJoinedUnlimited", "questsPerWeek", "guildsCreated", "coursesCreated", "beyondInCredits", "creditsPerMonth",
    ]);
    expect(planFeatures(free).find((f) => f.key === "questsPerWeek")?.values).toEqual({ count: 2 });
    expect(planFeatures(plan({ code: "STRUCTURE", min_seats: 3 })).map((f) => f.key)).toEqual([
      "proForEachSeat", "broadcast", "agents", "memory", "analytics", "minSeats",
    ]);
    expect(planFeatures(plan({})).map((f) => f.key)).toEqual(["creditsPerMonth", "questsPerWeek", "creationsUnlimited", "commissionDiscount"]);
    expect(planFeatures(plan({ code: "TERRITORY_BUILDER" })).at(-1)?.key).toBe("territoryTools");
  });
});
