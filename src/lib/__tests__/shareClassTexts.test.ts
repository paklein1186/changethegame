/**
 * Textes de la part B (décisions PA, 2026-12-14) : elle s'appelle « Sociétaires » (« Members »), donne une voix en
 * assemblée générale et l'accès aux assemblées, sans pondération par l'XP, sans niveau requis, sans dividende.
 * Ces gardes empêchent l'ancienne promesse (vote pondéré par l'XP, niveau 5+, dividendes) de revenir.
 */
import { describe, expect, it } from "vitest";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";
import { SHARE_CLASSES } from "@/lib/colleges";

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

/**
 * Décisions PA du 2026-12-14 (suite) : la part B retrouve la feuille de route, la visibilité et l'accès anticipé,
 * toujours sans XP ni dividende ; les parts A et C gardent leurs dividendes ; voix et sièges suivent SHARE_CLASSES,
 * une voix par personne selon la classe agréée la plus haute, sans pondération XP ni logarithme.
 */
const rights = (lang: Dict, key: string) => ((lang.cooperativeVenturePage as Dict)[key] as string[]).map(String);

describe("droits de la part B rendus", () => {
  it("feuille de route, visibilité et accès anticipé sur la page coopérative et la page des parts", () => {
    expect(rights(fr, "classBRights")).toEqual(
      expect.arrayContaining([
        "Influence sur la feuille de route et vote sur les fonctionnalités",
        "Visibilité en tant que copropriétaire",
        "Accès anticipé aux nouvelles fonctionnalités",
      ]),
    );
    expect(rights(en, "classBRights")).toEqual(
      expect.arrayContaining(["Roadmap influence and feature voting", "Visibility as a platform co-owner", "Early access to new features"]),
    );
    for (const lang of [fr, en]) {
      const shares = lang.uiSharesPage as Dict;
      for (const k of ["classBRoadmap", "classBVisibility", "classBEarlyAccess"]) expect(String(shares[k] ?? "")).not.toBe("");
    }
  });

  it("reste sans dividende ni siège de collège", () => {
    expect(rights(fr, "classBRights")).toEqual(expect.arrayContaining(["Sans dividende", "Sans siège de collège"]));
    expect(rights(en, "classBRights")).toEqual(expect.arrayContaining(["No dividend", "No college seat"]));
  });
});

describe("textes des parts A et C", () => {
  it("annoncent les voix et sièges de SHARE_CLASSES", () => {
    for (const c of ["A", "C"] as const) {
      const { votes, seats } = SHARE_CLASSES[c];
      expect(rights(fr, `class${c}Rights`)).toEqual(
        expect.arrayContaining([`${votes} voix en assemblée générale`, `${seats} sièges de collège (maisons)`]),
      );
      expect(rights(en, `class${c}Rights`)).toEqual(
        expect.arrayContaining([`${votes} votes at the general assembly`, `${seats} college seats (houses)`]),
      );
    }
    expect((fr.cooperativeVenturePage as Dict).classAGovWeightVal).toBe(`${SHARE_CLASSES.A.votes} voix par personne`);
    expect((en.cooperativeVenturePage as Dict).classAGovWeightVal).toBe(`${SHARE_CLASSES.A.votes} votes per person`);
  });

  it("gardent leurs dividendes", () => {
    for (const c of ["A", "C"]) {
      expect(rights(fr, `class${c}Rights`)).toContain("Éligibilité aux dividendes (surplus annuel)");
      expect(rights(en, `class${c}Rights`)).toContain("Dividend eligibility (annual surplus)");
    }
  });

  it("donnent le prix de la part C", () => {
    expect(String((fr.cooperativeVenturePage as Dict).classCDesc)).toContain("3 000 €");
    expect(String((en.cooperativeVenturePage as Dict).classCDesc)).toContain("€3,000");
  });

  it("ne pondèrent la gouvernance ni par l'XP ni par un logarithme", () => {
    for (const lang of [fr, en]) {
      const coop = lang.cooperativeVenturePage as Dict;
      const texts = Object.entries(coop)
        .filter(([k]) => /^class[AC]/.test(k))
        .flatMap(([, v]) => (Array.isArray(v) ? v : [v]))
        .map(String);
      for (const text of texts) expect(text).not.toMatch(/\bXP\b|logarithm/i);
      const shares = lang.uiSharesPage as Dict;
      expect(shares.xpThresholdForRepresentatives).toBeUndefined();
      expect(shares.organisationRepresentativesMustHoldSufficientXp).toBeUndefined();
      const admin = lang.uiAdminSystemGovernance as Dict;
      for (const v of Object.values(admin)) expect(String(v)).not.toMatch(/log\(|logarithm/i);
      expect(String((lang.governancePage as Dict).votingShares)).not.toMatch(/moderate|modéré/i);
    }
  });
});

describe("accès à la part C", () => {
  it("s'adresse aux partenaires, acteurs et réseaux, sur agrément du cercle restreint", () => {
    expect((fr.cooperativeVenturePage as Dict).classCSub).toBe("Partenaires · Acteurs · Réseaux");
    expect((en.cooperativeVenturePage as Dict).classCSub).toBe("Partners · Actors · Networks");
    for (const lang of [fr, en]) {
      const coop = lang.cooperativeVenturePage as Dict;
      expect(coop.classCBadge).toBe((lang.uiSharesPage as Dict).classCAdmission);
      expect(String(coop.classCBadge)).not.toMatch(/invitation/i);
      expect((lang.uiSharesPage as Dict).institutional).toBeUndefined();
    }
  });
});
