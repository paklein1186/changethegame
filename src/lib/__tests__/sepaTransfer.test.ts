import { describe, expect, it } from "vitest";
import { bicIsValid, epcPayload, formatIban, ibanIsValid } from "@/lib/sepaTransfer";

// IBAN d'exemple publiés par les banques nationales (aucun compte réel).
const BE = "BE71 0961 2345 6769";
const FR = "FR76 3000 6000 0112 3456 7890 189";

describe("sepaTransfer", () => {
  it("vérifie la clé de l'IBAN", () => {
    expect(ibanIsValid(BE)).toBe(true);
    expect(ibanIsValid(FR.toLowerCase())).toBe(true);
    expect(ibanIsValid("BE71 0961 2345 6768")).toBe(false);
    expect(ibanIsValid("BE71")).toBe(false);
  });

  it("met l'IBAN en groupes de quatre", () => {
    expect(formatIban("be71096123456769")).toBe("BE71 0961 2345 6769");
  });

  it("reconnaît un BIC de 8 ou 11 caractères", () => {
    expect(bicIsValid("GKCC BE BB")).toBe(true);
    expect(bicIsValid("GEBABEBB036")).toBe(true);
    expect(bicIsValid("GEBA")).toBe(false);
  });

  it("écrit le code QR EPC", () => {
    expect(epcPayload({ beneficiary: "Trois Tiers ASBL", iban: BE, bic: "gkccbebb", amountCents: 10000, currency: "eur", text: "ADH-ABCD1234" }))
      .toBe("BCD\n002\n1\nSCT\nGKCCBEBB\nTrois Tiers ASBL\nBE71096123456769\nEUR100.00\n\n\nADH-ABCD1234");
  });

  it("laisse le BIC vide s'il manque ou ne ressemble pas à un BIC", () => {
    const payload = epcPayload({ beneficiary: "X", iban: BE, bic: "??", amountCents: 1, currency: "EUR", text: "r" });
    expect(payload?.split("\n")[4]).toBe("");
    expect(payload?.split("\n")[7]).toBe("EUR0.01");
  });

  it("refuse ce qu'une app bancaire ne pourrait pas payer", () => {
    const base = { beneficiary: "X", iban: BE, bic: null as string | null, amountCents: 100, currency: "eur", text: "r" };
    expect(epcPayload({ ...base, beneficiary: " " })).toBeNull();
    expect(epcPayload({ ...base, iban: "BE00" })).toBeNull();
    expect(epcPayload({ ...base, currency: "chf" })).toBeNull();
    expect(epcPayload({ ...base, amountCents: 0 })).toBeNull();
  });
});
