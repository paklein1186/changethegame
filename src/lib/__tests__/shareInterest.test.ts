/**
 * Achat de parts fermé (décision PA du 2026-12-15) : « Manifester mon intérêt » prépare un e-mail qui porte la classe
 * et le nombre choisis, sans rien écrire en base. Un seul drapeau rouvre l'achat.
 */
import { describe, expect, it } from "vitest";
import i18next from "i18next";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";
import { CONTACT_EMAIL } from "@/lib/contactMail";
import { SHARE_PURCHASE_OPEN, shareInterestMailto } from "@/lib/shareClassFacts";
import { parseShareholderCounts } from "@/lib/cooperativeShareholders";

const i18n = i18next.createInstance();
await i18n.init({ lng: "fr", resources: { fr: { translation: fr }, en: { translation: en } }, interpolation: { escapeValue: false } });
const tFr = i18n.getFixedT("fr");
const tEn = i18n.getFixedT("en");

/** Sujet et texte d'un lien mailto, décodés. */
function parts(href: string) {
  const [to, query] = href.replace(/^mailto:/, "").split("?");
  const params = new URLSearchParams(query);
  return { to, subject: params.get("subject") ?? "", body: params.get("body") ?? "" };
}

describe("SHARE_PURCHASE_OPEN", () => {
  it("est fermé tant que la vérification juridique n'est pas faite", () => {
    expect(SHARE_PURCHASE_OPEN).toBe(false);
  });
});

describe("shareInterestMailto", () => {
  it("porte la classe et le nombre de parts choisis, vers l'adresse de contact", () => {
    const m = parts(shareInterestMailto(tFr, { shareClass: "B", quantity: 3 }));
    expect(m.to).toBe(CONTACT_EMAIL);
    expect(m.subject).toBe("Intérêt pour des parts B");
    expect(m.body).toContain("Classe : Parts B — Sociétaires");
    expect(m.body).toContain("Nombre de parts : 3");
    expect(m.body).toContain("rien n'est encaissé");
  });

  it("sans choix : un sujet général, ni classe ni nombre", () => {
    const m = parts(shareInterestMailto(tFr));
    expect(m.subject).toBe("Intérêt pour des parts de la coopérative");
    expect(m.body).not.toContain("Classe :");
    expect(m.body).not.toContain("Nombre de parts");
  });

  it("une classe sans nombre (A, C) : la classe seule", () => {
    const m = parts(shareInterestMailto(tFr, { shareClass: "A" }));
    expect(m.subject).toBe("Intérêt pour des parts A");
    expect(m.body).toContain("Parts A — Fondateur·ices");
    expect(m.body).not.toContain("Nombre de parts");
  });

  it("en anglais", () => {
    const m = parts(shareInterestMailto(tEn, { shareClass: "C", quantity: 2 }));
    expect(m.subject).toBe("Interest in Class C shares");
    expect(m.body).toContain("Number of shares: 2");
  });
});

describe("parseShareholderCounts", () => {
  it("un nombre par classe, les autres colonnes ignorées, une classe absente à 0", () => {
    expect(parseShareholderCounts([
      { share_class: "A", holders: 2 },
      { share_class: "B", holders: "14", user_id: "x" },
      { share_class: "Z", holders: 9 },
    ])).toEqual({ A: 2, B: 14, C: 0 });
  });

  it("tolère une réponse vide ou inattendue", () => {
    expect(parseShareholderCounts(null)).toEqual({ A: 0, B: 0, C: 0 });
    expect(parseShareholderCounts([{ share_class: "B", holders: -3 }])).toEqual({ A: 0, B: 0, C: 0 });
  });
});
