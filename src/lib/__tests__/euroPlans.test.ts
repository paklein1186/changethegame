import { describe, expect, it } from "vitest";
import { ADHESION_MODEL, showsLegacyAmounts, splitPlans } from "@/lib/euroPlans";

describe("formules en euros", () => {
  it("n'affiche les montants par personne et par lieu que sur une ancienne formule qui en a", () => {
    expect(showsLegacyAmounts({ perSeat: false, perPerson: "50", perSmallPlace: "0", perLargePlace: "0" })).toBe(true);
    expect(showsLegacyAmounts({ perSeat: false, perPerson: "0", perSmallPlace: "0,0", perLargePlace: "" })).toBe(false);
    expect(showsLegacyAmounts({ perSeat: true, perPerson: "50", perSmallPlace: "60", perLargePlace: "100" })).toBe(false);
  });

  it("range les formules retirées à part, mais jamais une formule pas encore enregistrée", () => {
    const rows = [{ active: true }, { active: false }, { active: false, isNew: true }, { active: true }];
    expect(splitPlans(rows)).toEqual({ offered: [0, 2, 3], retired: [1] });
  });

  it("propose la formule du Handbook : 100 € par an, par siège, payable par virement", () => {
    expect(ADHESION_MODEL).toMatchObject({ code: "adhesion", base: "100", billing_interval: "year", perSeat: true, transfer: true, active: true });
    expect(ADHESION_MODEL.description).not.toMatch(/en cours|à compléter/i);
  });
});
