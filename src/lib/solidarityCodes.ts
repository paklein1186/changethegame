// Sans 0/O, 1/I/L : un code se dicte et se recopie sans erreur.
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

/** Code proposé à l'admin : dix caractères au hasard, pour qu'il ne se devine pas. */
export function newSolidarityCode(): string {
  return [...crypto.getRandomValues(new Uint32Array(10))].map((n) => ALPHABET[n % ALPHABET.length]).join("");
}

/** Même règle que la base : majuscules et chiffres, sans espaces ni tirets. */
export const normalizeSolidarityCode = (raw: string): string => raw.toUpperCase().replace(/[^A-Z0-9]/g, "");

export type SolidarityCodeState = "active" | "suspended" | "expired" | "exhausted";

export function solidarityCodeState(
  code: { active: boolean; expires_at: string | null; max_uses: number | null }, used: number, now = Date.now(),
): SolidarityCodeState {
  if (!code.active) return "suspended";
  if (code.expires_at && Date.parse(code.expires_at) <= now) return "expired";
  if (code.max_uses !== null && used >= code.max_uses) return "exhausted";
  return "active";
}
