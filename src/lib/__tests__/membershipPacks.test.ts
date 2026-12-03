import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { minPlaces, packQuote, type PackPricing } from "../membershipPacks";
import { activateFromSubscription, beneficiaryPlan } from "../../../supabase/functions/_shared/guild-euro-membership";
import { convertGuildPlans } from "../../../supabase/functions/_shared/guild-plan-conversion";
import { fakeAdmin } from "../../../supabase/functions/_shared/fake-admin.test-helper";

// Montants d'exemple : chaque guilde règle les siens.
const pack = (over: Partial<PackPricing>): PackPricing =>
  ({ pack_type: "organisation", base_amount_cents: 10000, per_extra_person_cents: 10000, included_places: 1, ...over });

describe("packs d'adhésion", () => {
  it("un pack simple vaut pour une seule adhésion", () => {
    for (const pack_type of ["adherent", "lieu"] as const) {
      expect(packQuote(pack({ pack_type }), 1)).toEqual({ places: 1, amountCents: 10000, codes: 0 });
      expect(packQuote(pack({ pack_type }), 2)).toBeNull();
    }
  });

  it("organisation : N fois le prix, la première place revient à la personne qui paie", () => {
    expect(packQuote(pack({}), 1)).toEqual({ places: 1, amountCents: 10000, codes: 0 });
    expect(packQuote(pack({}), 3)).toEqual({ places: 3, amountCents: 30000, codes: 2 });
  });

  it("réseau : toutes les places vont aux lieux", () => {
    expect(packQuote(pack({ pack_type: "reseau" }), 8)).toEqual({ places: 8, amountCents: 80000, codes: 8 });
  });

  it("acteur : la guilde décide si une place est comprise dans le montant", () => {
    const acteur = pack({ pack_type: "acteur_public", base_amount_cents: 30000 });
    expect(packQuote(acteur, 1)?.amountCents).toBe(30000);
    expect(packQuote(acteur, 2)?.amountCents).toBe(40000);
    expect(packQuote({ ...acteur, included_places: 0 }, 1)?.amountCents).toBe(40000);
  });

  it("on prend au moins les places comprises, et un nombre entier raisonnable", () => {
    const trois = pack({ included_places: 3 });
    expect(minPlaces(trois)).toBe(3);
    expect(packQuote(trois, 2)).toBeNull();
    expect(packQuote(trois, 3)?.amountCents).toBe(10000);
    for (const n of [0, -1, 1.5, 501, NaN]) expect(packQuote(pack({}), n)).toBeNull();
  });

  it("la copie des fonctions serveur est identique", () => {
    const read = (p: string) => readFileSync(p, "utf8");
    expect(read("supabase/functions/_shared/membership-packs.ts")).toBe(read("src/lib/membershipPacks.ts"));
  });
});

describe("places d'un pack", () => {
  it("une place donne la formule prévue, jamais le pack de la personne qui paie", () => {
    expect(beneficiaryPlan({ code: "organisation", pack_type: "organisation", extra_person_plan_code: "adherent" }, "extra_person")).toBe("adherent");
    expect(beneficiaryPlan({ code: "organisation", pack_type: "organisation" }, "extra_person")).toBeNull();
    expect(beneficiaryPlan({ code: "accompagnant_organisation" }, "extra_person")).toBe("accompagnant_organisation");
  });

  it("le paiement d'un réseau crée un code par place, une seule fois", async () => {
    const db = fakeAdmin({
      guilds: [{ id: "g", name: "Guilde", stripe_account_ref: "GUILD", created_by_user_id: "admin" }],
      guild_membership_plans: [
        { guild_id: "g", code: "reseau", pack_type: "reseau", extra_person_plan_code: "lieu", badge_codes: [] },
        { guild_id: "g", code: "lieu", pack_type: "lieu", badge_codes: [] },
      ],
    });
    const sub = {
      id: "sub", customer: "cus", current_period_end: Math.floor(Date.now() / 1000) + 86400,
      metadata: { kind: "guild_membership", guild_id: "g", user_id: "payeur", plan_code: "reseau", extra_persons: "3", pack_places: "3" },
    };
    await activateFromSubscription(db, "GUILD", sub, 30000, "eur", false);
    await activateFromSubscription(db, "GUILD", sub, 30000, "eur", false);
    const codes = db.tables.guild_membership_codes;
    expect(codes.map((c: { plan_code: string }) => c.plan_code)).toEqual(["lieu", "lieu", "lieu"]);
  });
});

describe("conversion des anciennes formules", () => {
  const END = new Date(Date.now() + 100 * 86400_000).toISOString();
  const setup = () => {
    const db = fakeAdmin({
      guild_membership_plans: [
        { guild_id: "g", code: "citoyen", active: false, replaced_by_plan_code: "adherent" },
        { guild_id: "g", code: "vendue", active: true, replaced_by_plan_code: "adherent" },
        { guild_id: "g", code: "adherent", active: true, pack_type: "adherent" },
      ],
      user_guild_plans: [
        { id: "1", guild_id: "g", user_id: "payeur", plan_code: "citoyen", status: "active", current_period_end: END, stripe_subscription_id: "s1" },
        { id: "2", guild_id: "g", user_id: "beneficiaire", plan_code: "citoyen", status: "active", current_period_end: END, stripe_subscription_id: "s1" },
        { id: "3", guild_id: "g", user_id: "panne", plan_code: "citoyen", status: "active", current_period_end: END, stripe_subscription_id: "ko" },
        { id: "4", guild_id: "g", user_id: "retard", plan_code: "citoyen", status: "past_due", current_period_end: END, stripe_subscription_id: "s4" },
        { id: "5", guild_id: "g", user_id: "vendue", plan_code: "vendue", status: "active", current_period_end: END, stripe_subscription_id: "s5" },
        { id: "6", guild_id: "g", user_id: "place", plan_code: "citoyen", status: "active", current_period_end: END, stripe_subscription_id: "pack" },
      ],
    });
    const calls: { fn: string; args: Record<string, unknown> }[] = [];
    const admin = Object.assign(db, { rpc: async (fn: string, args: Record<string, unknown>): Promise<{ data: string | number; error: null }> => { calls.push({ fn, args }); return { data: fn === "convert_guild_plan_codes" ? 2 : "adherent", error: null }; } });
    const updates: { id: string; patch: Record<string, unknown> }[] = [];
    const stripe = { subscriptions: {
      retrieve: async (id: string) => {
        if (id === "ko") throw new Error("down");
        return { id, status: "active", metadata: { guild_id: "g", user_id: "payeur", plan_code: id === "pack" ? "organisation" : "citoyen" } };
      },
      update: async (id: string, patch: Record<string, unknown>) => { updates.push({ id, patch }); },
    } };
    return { admin, stripe, calls, updates };
  };

  it("l'aperçu ne change rien", async () => {
    const { admin, stripe, calls, updates } = setup();
    const r = await convertGuildPlans(admin, stripe, "g", false);
    expect([calls.length, updates.length]).toEqual([0, 0]);
    expect(r.lines.map((l) => l.result)).toEqual(["preview", "preview", "stripe_error", "preview"]);
    expect(r.past_due).toBe(1);
  });

  it("arrête chaque abonnement une fois et ne convertit pas si Stripe ne répond pas", async () => {
    const { admin, stripe, calls, updates } = setup();
    const r = await convertGuildPlans(admin, stripe, "g", true);
    expect(updates).toEqual([{ id: "s1", patch: {
      cancel_at_period_end: true,
      metadata: { guild_id: "g", user_id: "payeur", plan_code: "adherent", converted_from: "citoyen" },
    } }]);
    const converted = calls.filter((c) => c.fn === "convert_guild_plan_row").map((c) => [c.args._row_id, c.args._stop_renewal]);
    // La place offerte par un pack qui se renouvelle est convertie sans arrêter l'abonnement de ce pack.
    expect(converted).toEqual([["1", true], ["2", true], ["6", false]]);
    expect(r.codes).toBe(2);
  });
});
