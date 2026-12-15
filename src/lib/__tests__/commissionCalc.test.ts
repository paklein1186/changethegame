import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_COMMISSION_SETTINGS, commissionSplit, draftToSettings, formatRate, parseCommission, parseCommissionSettings,
  settingsToDraft, toCents, validPercent,
} from "../commissionCalc";

const ROOT = path.resolve(__dirname, "../../..");
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf8");

describe("lecture du calcul du serveur", () => {
  it("lit la réponse de platform_commission en tranches", () => {
    const r = parseCommission({
      rate: 6.1, fee_cents: 30500,
      details: {
        mode: "tranches", amount_cents: 500000, base_rate: 6.1, tier: null, plan_discount_percent: 0,
        member_discount_percent: 0, floor_percent: 1, floor_applied: false,
        tranches: [
          { min_amount: 0, max_amount: 500, rate: 10, part_cents: 50000, commission_cents: 5000 },
          { min_amount: 500, max_amount: 2000, rate: 7, part_cents: 150000, commission_cents: 10500 },
          { min_amount: 2000, max_amount: 10000, rate: 5, part_cents: 300000, commission_cents: 15000 },
        ],
      },
    });
    expect(r?.feeCents).toBe(30500);
    expect(r?.mode).toBe("tranches");
    expect(r?.tranches.map((t) => t.commissionCents)).toEqual([5000, 10500, 15000]);
    expect(commissionSplit(5000, r)).toEqual({ rate: 6.1, commission: 305, payout: 4695 });
  });

  it("lit un palier et les remises", () => {
    const r = parseCommission({
      rate: "4", fee_cents: "6000",
      details: { mode: "palier", amount_cents: 150000, base_rate: 7, tier: { min_amount: 500, max_amount: 2000, rate: 7 },
        plan_discount_percent: 20, member_discount_percent: 0, floor_percent: 1, floor_applied: false },
    });
    expect(r?.tier).toEqual({ minAmount: 500, maxAmount: 2000, rate: 7 });
    expect(r?.planDiscountPercent).toBe(20);
    expect(r?.rate).toBe(4);
  });

  it("refuse une réponse inutilisable plutôt que d'afficher un chiffre inventé", () => {
    expect(parseCommission(null)).toBeNull();
    expect(parseCommission({ rate: 10 })).toBeNull();
    expect(parseCommission({ rate: 10, fee_cents: 1.5 })).toBeNull();
    expect(parseCommission({ rate: 10, fee_cents: -3 })).toBeNull();
    expect(commissionSplit(100, null)).toBeNull();
  });

  it("centimes arrondis comme les fonctions de paiement", () => {
    expect(toCents(12.345)).toBe(1235);
    expect(toCents(0.1 + 0.2)).toBe(30);
    expect(toCents(Number.NaN)).toBe(0);
  });

  it("taux lisible", () => {
    expect(formatRate(6.1, "fr")).toBe("6,1");
    expect(formatRate(10, "en")).toBe("10");
    expect(formatRate(5.6789, "en")).toBe("5.68");
  });
});

describe("réglage", () => {
  it("les valeurs par défaut redonnent les 10 % d'avant", () => {
    expect(DEFAULT_COMMISSION_SETTINGS).toEqual({
      commission_mode: "flat", flat_percent: 10, apply_plan_discount: false, member_discount_percent: 0,
      discount_stacking: "cumul", floor_percent: 1,
    });
  });

  it("lit une ligne de la table, numeric en texte compris", () => {
    expect(parseCommissionSettings({
      commission_mode: "tranches", flat_percent: "10.0000", apply_plan_discount: true, member_discount_percent: "20.0000",
      discount_stacking: "best", floor_percent: "1.0000",
    })).toEqual({
      commission_mode: "tranches", flat_percent: 10, apply_plan_discount: true, member_discount_percent: 20,
      discount_stacking: "best", floor_percent: 1,
    });
    expect(parseCommissionSettings({ commission_mode: "autre" }).commission_mode).toBe("flat");
  });

  it("le brouillon refuse un pourcentage hors de 0 à 100", () => {
    const d = settingsToDraft(DEFAULT_COMMISSION_SETTINGS);
    expect(draftToSettings(d)).toEqual(DEFAULT_COMMISSION_SETTINGS);
    expect(draftToSettings({ ...d, member_discount_percent: "12,5" })?.member_discount_percent).toBe(12.5);
    expect(draftToSettings({ ...d, flat_percent: "150" })).toBeNull();
    expect(draftToSettings({ ...d, floor_percent: "" })).toBeNull();
    expect(draftToSettings({ ...d, floor_percent: "-1" })).toBeNull();
    expect(validPercent("abc")).toBeNull();
  });
});

describe("aucun taux en dur", () => {
  it("les fonctions de paiement demandent la commission à la base", () => {
    for (const fn of ["booking-checkout", "course-checkout", "event-checkout"]) {
      const src = read(`supabase/functions/${fn}/index.ts`);
      expect(src, fn).toContain("platformCommission(");
      expect(src, fn).not.toMatch(/priceInCents\s*\*\s*0?\.\d/);
    }
  });

  it("les valeurs par défaut de l'écran sont celles de la table", () => {
    const sql = read("supabase/migrations/20270119210000_platform_commission.sql");
    expect(sql).toMatch(/commission_mode text NOT NULL DEFAULT 'flat'/);
    expect(sql).toMatch(/flat_percent numeric\(7,4\) NOT NULL DEFAULT 10 /);
    expect(sql).toMatch(/apply_plan_discount boolean NOT NULL DEFAULT false/);
    expect(sql).toMatch(/member_discount_percent numeric\(7,4\) NOT NULL DEFAULT 0 /);
    expect(sql).toMatch(/discount_stacking text NOT NULL DEFAULT 'cumul'/);
    expect(sql).toMatch(/floor_percent numeric\(7,4\) NOT NULL DEFAULT 1 /);
  });
});
