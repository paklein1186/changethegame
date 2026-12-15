import { describe, expect, it } from "vitest";
import i18next from "i18next";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";
import { SHARE_CLASSES } from "@/lib/colleges";
import { SHARE_CLASS_ORDER, formatEuros, shareClassFacts, sharesTotal, votesByClass } from "@/lib/shareClassFacts";

const i18n = i18next.createInstance();
await i18n.init({ lng: "fr", resources: { fr: { translation: fr }, en: { translation: en } }, interpolation: { escapeValue: false } });
const tFr = i18n.getFixedT("fr");
const tEn = i18n.getFixedT("en");

/** Espaces insécables (fr-FR) ramenés à des espaces simples pour comparer. */
const plain = (s: string) => s.replace(/\s/g, " ");

describe("formatEuros", () => {
  it("écrit les montants à la française et à l'anglaise, sans centimes", () => {
    expect(plain(formatEuros(25000, "fr"))).toBe("25 000 €");
    expect(formatEuros(25000, "en")).toBe("€25,000");
    expect(plain(formatEuros(10, "fr-FR"))).toBe("10 €");
  });
});

describe("shareClassFacts", () => {
  it("lit prix, voix et sièges de chaque classe dans SHARE_CLASSES", () => {
    for (const c of SHARE_CLASS_ORDER) {
      const { price, votes, seats } = SHARE_CLASSES[c];
      const f = shareClassFacts(c, tFr, "fr");
      expect(plain(f.price)).toBe(`${plain(formatEuros(price, "fr"))} la part`);
      expect(f.votes).toBe(`${votes} voix par personne`);
      expect(f.seats).toBe(seats > 0 ? `${seats} maisons thématiques` : "Aucun");
      const e = shareClassFacts(c, tEn, "en");
      expect(e.price).toBe(`${formatEuros(price, "en")} per share`);
      expect(e.votes).toBe(votes === 1 ? "1 vote per person" : `${votes} votes per person`);
    }
  });

  it("donne les trois prix décidés : B 10 €, C 3 000 €, A 25 000 €", () => {
    expect(plain(shareClassFacts("B", tFr, "fr").price)).toBe("10 € la part");
    expect(plain(shareClassFacts("C", tFr, "fr").price)).toBe("3 000 € la part");
    expect(shareClassFacts("A", tEn, "en").price).toBe("€25,000 per share");
  });

  it("nomme les classes et qui agrée", () => {
    expect(shareClassFacts("A", tFr, "fr").title).toBe("Parts A — Fondateur·ices");
    expect(shareClassFacts("A", tEn, "en").title).toBe("Class A — Founders");
    for (const c of SHARE_CLASS_ORDER) expect(shareClassFacts(c, tFr, "fr").who).toContain("cercle restreint");
  });
});

describe("sharesTotal et votesByClass", () => {
  it("calcule l'affichage depuis SHARE_CLASSES", () => {
    expect(sharesTotal("B", 3)).toBe(3 * SHARE_CLASSES.B.price);
    expect(votesByClass()).toEqual({ a: SHARE_CLASSES.A.votes, b: SHARE_CLASSES.B.votes, c: SHARE_CLASSES.C.votes });
  });

  it("remplit la phrase de gouvernance sans chiffre écrit en dur", () => {
    expect(tFr("cooperativeGovernance.assemblyP", votesByClass())).toContain(
      `B : ${SHARE_CLASSES.B.votes}, C : ${SHARE_CLASSES.C.votes}, A : ${SHARE_CLASSES.A.votes}`,
    );
  });
});
