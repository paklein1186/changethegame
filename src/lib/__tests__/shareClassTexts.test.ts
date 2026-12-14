/**
 * Textes de la part B (décisions PA, 2026-12-14) : elle s'appelle « Sociétaires » (« Members »), donne une voix en
 * assemblée générale et l'accès aux assemblées, sans pondération par l'XP, sans niveau requis, sans dividende.
 * Ces gardes empêchent l'ancienne promesse (vote pondéré par l'XP, niveau 5+, dividendes) de revenir.
 */
import { describe, expect, it } from "vitest";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";

type Dict = Record<string, unknown>;

/** Tous les textes de la part B d'une langue : page coopérative, page des parts et badges. */
function classBTexts(lang: Dict): string[] {
  const coop = lang.cooperativeVenturePage as Dict;
  const shares = lang.uiSharesPage as Dict;
  const fromCoop = Object.entries(coop)
    .filter(([k]) => k.startsWith("classB") || k === "joinClassB" || k === "ctaClassB")
    .flatMap(([, v]) => (Array.isArray(v) ? v : [v]));
  const fromShares = ["member", "memberShares", "classBNoWeighting", "classBNoDividend", "classBAdmissionNote"].map((k) => shares[k]);
  const badges = [(lang.uiUserProfile as Dict).member, (lang.uiWalletTab as Dict).member, (lang.uiXpCreditsConfig as Dict).memberShareClass];
  return [...fromCoop, ...fromShares, ...badges].map(String);
}

describe("textes de la part B", () => {
  it("s'appelle Sociétaires en français et Members en anglais", () => {
    expect((fr.cooperativeVenturePage as Dict).classBTitle).toBe("Classe B — Sociétaires");
    expect((en.cooperativeVenturePage as Dict).classBTitle).toBe("Class B — Members");
    expect((fr.uiSharesPage as Dict).member).toBe("Sociétaire");
  });

  it("ne garde ni Intendant ni Steward", () => {
    for (const text of [...classBTexts(fr), ...classBTexts(en)]) {
      expect(text).not.toMatch(/intendant|steward/i);
    }
  });

  it("ne promet ni vote pondéré par l'XP, ni niveau pour voter, ni dividende", () => {
    for (const text of classBTexts(fr)) {
      expect(text).not.toMatch(/pondéré par l'XP|XP \+|Niveau 5|niveaux 5|Éligibilité aux dividendes/);
    }
    for (const text of classBTexts(en)) {
      expect(text).not.toMatch(/XP-weighted|XP \+|Level 5|levels 5|Dividend eligibility/);
    }
  });

  it("décrit une voix par personne, pas un système logarithmique", () => {
    for (const lang of [fr, en]) {
      const intro = String((lang.uiSharesPage as Dict).changethegameIsCoOwnedByIts);
      expect(intro).not.toMatch(/logarithm/i);
    }
    expect(String((fr.uiSharesPage as Dict).changethegameIsCoOwnedByIts)).toContain("une voix");
    expect(String((en.uiSharesPage as Dict).changethegameIsCoOwnedByIts)).toContain("one vote");
  });
});
