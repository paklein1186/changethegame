import { describe, expect, it } from "vitest";
import { daysLeft, signalLabel, type ProfileSignal } from "../profileSignals";

const base: ProfileSignal = {
  id: "1", signal_type: "domaine_public", source: "email", value: "commune.be", evidence: null, weight: 3,
  created_at: "2026-12-01T00:00:00Z", expires_at: "2027-03-01T00:00:00Z", confirmed_at: null,
  type: { use_case: "territoire", label_fr: "Domaine d'une administration", label_en: "Public administration domain" },
};

describe("profileSignals", () => {
  it("compte les jours avant effacement", () => {
    expect(daysLeft(base, new Date("2027-02-27T00:00:00Z"))).toBe(2);
    expect(daysLeft(base, new Date("2027-04-01T00:00:00Z"))).toBe(0);
  });
  it("garde sans échéance un signal confirmé", () => {
    expect(daysLeft({ ...base, confirmed_at: "2026-12-02T00:00:00Z" })).toBeNull();
  });
  it("traduit le libellé du type", () => {
    expect(signalLabel(base, "fr")).toBe("Domaine d'une administration");
    expect(signalLabel(base, "en")).toBe("Public administration domain");
    expect(signalLabel({ ...base, type: null }, "fr")).toBe("domaine_public");
  });
});
