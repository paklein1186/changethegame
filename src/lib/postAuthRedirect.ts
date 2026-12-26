/**
 * Où revenir après la connexion ou l'inscription (« Je peux aider » sur un besoin, une invitation, une page qui
 * demande un compte). Gardé dans `localStorage`, pas dans `sessionStorage` : le lien de confirmation par e-mail
 * s'ouvre souvent dans un nouvel onglet, et le retour était perdu. Une heure au plus, pour qu'un ancien retour ne
 * ressorte pas des jours plus tard sans prévenir ; seulement une adresse du site.
 */
const KEY = "postAuthRedirect";
const MAX_AGE_MS = 60 * 60 * 1000;

const store = (): Storage | null => {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
};

/** Une adresse du site seulement (« /quests/… »), jamais « //ailleurs » ni « https://… ». */
export function isSiteRedirect(target: unknown): target is string {
  return typeof target === "string" && target.startsWith("/") && !target.startsWith("//") && !target.startsWith("/\\");
}

export function parsePostAuthRedirect(raw: string | null, now = Date.now()): string | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as { to?: unknown; at?: unknown };
    if (!isSiteRedirect(v?.to) || typeof v.at !== "number" || now - v.at > MAX_AGE_MS || v.at > now + 60_000) return null;
    return v.to;
  } catch {
    return null;
  }
}

export function savePostAuthRedirect(target: string, now = Date.now()): void {
  if (!isSiteRedirect(target)) return;
  try { store()?.setItem(KEY, JSON.stringify({ to: target, at: now })); } catch { /* stockage indisponible */ }
}

export function readPostAuthRedirect(): string | null {
  try {
    const s = store();
    const v = parsePostAuthRedirect(s?.getItem(KEY) ?? null);
    if (!v) s?.removeItem(KEY);
    return v;
  } catch {
    return null;
  }
}

export function clearPostAuthRedirect(): void {
  try { store()?.removeItem(KEY); } catch { /* rien */ }
  // Ancien emplacement : une valeur laissée par une version précédente ne doit pas ressortir.
  try { sessionStorage.removeItem(KEY); } catch { /* rien */ }
}

/** Lit le retour et l'oublie aussitôt : il ne sert qu'une fois. */
export function takePostAuthRedirect(): string | null {
  const v = readPostAuthRedirect();
  clearPostAuthRedirect();
  return v;
}
