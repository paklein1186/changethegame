/** Coordonnées bancaires d'une guilde et code QR de virement (norme EPC, lu par les apps bancaires belges et européennes). */

export interface BankDetails { beneficiary: string | null; iban: string | null; bic: string | null }

export const normalizeIban = (raw: string) => raw.replace(/\s+/g, "").toUpperCase();
export const normalizeBic = (raw: string) => raw.replace(/\s+/g, "").toUpperCase();

/** Même forme que la contrainte de la base, plus la clé de contrôle (modulo 97). */
export function ibanIsValid(raw: string): boolean {
  const iban = normalizeIban(raw);
  if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
  const digits = (iban.slice(4) + iban.slice(0, 4)).replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let rest = 0;
  for (const d of digits) rest = (rest * 10 + Number(d)) % 97;
  return rest === 1;
}

export const bicIsValid = (raw: string) => /^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(normalizeBic(raw));

/** « BE71 0961 2345 6769 » : plus facile à recopier. */
export const formatIban = (raw: string) => normalizeIban(raw).replace(/(.{4})/g, "$1 ").trim();

/**
 * Contenu du code QR de virement SEPA (EPC069-12, version 002). Null si un virement direct n'est pas possible :
 * bénéficiaire ou IBAN manquant, autre monnaie que l'euro, montant hors limites.
 */
export function epcPayload({ beneficiary, iban, bic, amountCents, currency, text }: BankDetails & { amountCents: number; currency: string; text: string }): string | null {
  const name = beneficiary?.trim().slice(0, 70);
  if (!name || !iban || !ibanIsValid(iban) || currency.toLowerCase() !== "eur") return null;
  if (!Number.isInteger(amountCents) || amountCents < 1 || amountCents > 99_999_999_999) return null;
  return [
    "BCD", "002", "1", "SCT",
    bic && bicIsValid(bic) ? normalizeBic(bic) : "",
    name,
    normalizeIban(iban),
    `EUR${(amountCents / 100).toFixed(2)}`,
    "", "", // ni code d'objet, ni communication structurée
    text.trim().slice(0, 140),
  ].join("\n");
}
