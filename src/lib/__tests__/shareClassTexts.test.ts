/**
 * Textes des classes de parts (décisions PA du 2026-12-14 et lot 2 de l'audit « À propos », 2026-12-15).
 * Une seule description (`shareClasses.*`, composant ShareClassCards) sert l'onglet Coopérative et /shares :
 * - la part B s'appelle « Sociétaires » (« Members »), une voix en AG, sans XP, sans niveau, sans dividende ;
 * - la part A s'appelle « Fondateur·ices » (« Founders ») : « Gardien·nes » désigne les gardien·nes de méthodologies ;
 * - A et C : un dividende éventuel, proposition soumise à l'assemblée générale, jamais un droit acquis (lot 5) ;
 *   voix, sièges et prix viennent de SHARE_CLASSES, jamais d'un texte ;
 * - l'XP ne donne aucun droit de gouvernance, et le seul organe d'agrément est le « cercle restreint » ;
 * - les collèges sont les maisons thématiques, plus les collèges utilisateurs / opérateurs / financeurs.
 */
import { describe, expect, it } from "vitest";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";

type Dict = Record<string, unknown>;
const LANGS = { fr: fr as Dict, en: en as Dict };

/** Toutes les chaînes d'un objet de traduction, à plat. */
function strings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(strings);
  if (value && typeof value === "object") return Object.values(value).flatMap(strings);
  return [];
}
const at = (lang: Dict, path: string): unknown => path.split(".").reduce<unknown>((o, k) => (o as Dict | undefined)?.[k], lang);
const cls = (lang: Dict, c: string) => at(lang, `shareClasses.${c}`) as Dict;

describe("noms des classes", () => {
  it("A — Fondateur·ices / Founders, B — Sociétaires / Members, C — Partenaires stratégiques", () => {
    expect(cls(LANGS.fr, "A").title).toBe("Parts A — Fondateur·ices");
    expect(cls(LANGS.en, "A").title).toBe("Class A — Founders");
    expect(cls(LANGS.fr, "B").title).toBe("Parts B — Sociétaires");
    expect(cls(LANGS.en, "B").title).toBe("Class B — Members");
    expect(cls(LANGS.fr, "C").title).toBe("Parts C — Partenaires stratégiques");
    expect((LANGS.fr.uiSharesPage as Dict).member).toBe("Sociétaire");
  });

  it("n'appellent plus la part A Gardien ni Guardian, nulle part où l'on parle des parts", () => {
    for (const lang of Object.values(LANGS)) {
      const texts = [
        ...strings(lang.shareClasses),
        ...strings(lang.uiSharesPage),
        ...strings(lang.aboutCooperative),
        ...strings(lang.uiShareholderCTA),
      ];
      for (const text of texts) expect(text).not.toMatch(/gardien|guardian/i);
    }
  });
});

describe("chiffres des parts", () => {
  it("aucun prix écrit en dur dans les textes des parts : il vient de SHARE_CLASSES", () => {
    for (const lang of Object.values(LANGS)) {
      const texts = [...strings(lang.shareClasses), ...strings(lang.uiSharesPage), ...strings(lang.aboutCooperative), ...strings(lang.shareInterest)];
      for (const text of texts) expect(text).not.toMatch(/\d[\d\s ,.]*\s?€|€\s?\d|\d+\s?k\b/);
    }
  });

  it("voix et sièges des phrases de gouvernance sont interpolés", () => {
    for (const lang of Object.values(LANGS)) {
      for (const path of ["cooperativeGovernance.assemblyP"]) {
        const text = String(at(lang, path));
        expect(text).toContain("{{a}}");
        expect(text).toContain("{{b}}");
        expect(text).toContain("{{c}}");
        expect(text).not.toMatch(/[ABC]\s?: \d/);
      }
    }
  });
});

describe("droits de la part B", () => {
  it("feuille de route, visibilité et accès anticipé, sans XP, sans dividende", () => {
    expect(cls(LANGS.fr, "B").rights).toEqual(
      expect.arrayContaining([
        "Influence sur la feuille de route et vote sur les fonctionnalités",
        "Visibilité en tant que copropriétaire",
        "Accès anticipé aux nouvelles fonctionnalités",
        "Sans dividende",
      ]),
    );
    expect(cls(LANGS.en, "B").rights).toEqual(
      expect.arrayContaining(["Roadmap influence and feature voting", "Visibility as a platform co-owner", "Early access to new features", "No dividend"]),
    );
  });

  it("ne promet ni vote pondéré par l'XP, ni niveau pour voter, ni dividende", () => {
    for (const text of strings(cls(LANGS.fr, "B"))) {
      expect(text).not.toMatch(/pondéré par l'XP|XP \+|Niveau 5|niveaux 5|Éligibilité aux dividendes|intendant/i);
    }
    for (const text of strings(cls(LANGS.en, "B"))) {
      expect(text).not.toMatch(/XP-weighted|XP \+|Level 5|levels 5|Dividend eligibility|steward/i);
    }
  });
});

describe("parts A et C", () => {
  it("un dividende éventuel, proposition soumise à l'assemblée générale (décision PA du 2026-12-15)", () => {
    for (const c of ["A", "C"]) {
      expect(cls(LANGS.fr, c).rights).toContain("Dividende éventuel, sur proposition soumise à l'assemblée générale");
      expect(cls(LANGS.en, c).rights).toContain("Possible dividend, as a proposal put to the general assembly");
    }
  });

  it("s'adressent, pour C, aux partenaires, acteurs et réseaux, sur agrément du cercle restreint", () => {
    expect(cls(LANGS.fr, "C").audience).toBe("Partenaires · Acteurs · Réseaux");
    expect(cls(LANGS.en, "C").audience).toBe("Partners · Actors · Networks");
    expect(String(cls(LANGS.fr, "C").who)).toContain("cercle restreint");
    expect(String(cls(LANGS.en, "C").who)).toContain("inner circle");
    for (const lang of Object.values(LANGS)) expect(String(cls(lang, "C").who)).not.toMatch(/invitation/i);
  });
});

describe("l'XP ne donne aucun droit de gouvernance", () => {
  it("aucun texte ne promet vote, proposition ou conseil par niveau XP", () => {
    for (const lang of Object.values(LANGS)) {
      const all = strings(lang);
      for (const text of all) {
        expect(text).not.toMatch(/conseil des intendants|steward council|conseil d'intendance|stewardship council/i);
        expect(text).not.toMatch(/(XP|niveaux?|levels?)[^.]{0,40}(débloquent|ouvrent|unlock|grants?|confère)[^.]{0,30}(gouvernance|governance)/i);
      }
    }
  });

  it("l'intro de /shares décrit une voix par personne, pas un logarithme", () => {
    expect(String((LANGS.fr.uiSharesPage as Dict).changethegameIsCoOwnedByIts)).toContain("une voix");
    expect(String((LANGS.en.uiSharesPage as Dict).changethegameIsCoOwnedByIts)).toContain("one vote");
    for (const lang of Object.values(LANGS)) {
      expect(String((lang.uiSharesPage as Dict).changethegameIsCoOwnedByIts)).not.toMatch(/logarithm/i);
      for (const v of strings(lang.uiAdminSystemGovernance)) expect(v).not.toMatch(/log\(|logarithm/i);
    }
  });
});

describe("collèges", () => {
  it("plus de collèges utilisateurs, opérateurs ou financeurs", () => {
    for (const lang of Object.values(LANGS)) {
      for (const text of strings(lang)) {
        expect(text).not.toMatch(/coll[eè]ge (utilisateurs|opérateurs|financeurs|pilotes)|(users|operators|funders|pilots) college/i);
        expect(text).not.toMatch(/utilisateurs, opérateurs, financeurs|users, operators, funders/i);
      }
    }
  });
});
