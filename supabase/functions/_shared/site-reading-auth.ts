/**
 * Qui peut faire lire un site par la plateforme (PA, 2026-12-14 : scrape-entity exige un compte, « oui clairement ») :
 * une personne connectée, dont le jeton de session est vérifié auprès du service d'authentification (getUser, pas
 * seulement la présence d'un en-tête), et 30 lectures par heure au plus, partagées entre scrape-entity et
 * scrape-organization. Les lectures sont comptées dans rate_limit_entries (action « site_reading »), la table de
 * trace des limites déjà tenue par check-rate-limit, fermée au navigateur et vidée au-delà de deux heures.
 *
 * Sans dépendance Deno : testé par src/lib/__tests__/siteReadingAuth.test.ts. Les fonctions fournissent le client.
 */

export const SITE_READING_ACTION = "site_reading";
export const SITE_READINGS_PER_HOUR = 30;

/** Le jeton d'un en-tête « Authorization: Bearer … », ou null. */
export function bearerToken(header: string | null | undefined): string | null {
  const m = /^Bearer\s+(\S+)$/i.exec((header ?? "").trim());
  return m ? m[1] : null;
}

/** Le minimum dont on a besoin d'un client Supabase avec la clé de service (rate_limit_entries). */
export interface QuotaDb {
  // deno-lint-ignore no-explicit-any
  from(table: string): any;
}

/**
 * Compte les lectures de la dernière heure ; s'il en reste, enregistre celle-ci et rend true. Une erreur de la base
 * refuse la lecture (on ne lit pas un site sans pouvoir la compter).
 */
export async function takeSiteReading(db: QuotaDb, userId: string, now: Date = new Date()): Promise<boolean> {
  const since = new Date(now.getTime() - 3600_000).toISOString();
  const { count, error } = await db.from("rate_limit_entries")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId).eq("action_type", SITE_READING_ACTION).gte("created_at", since);
  if (error || (count ?? 0) >= SITE_READINGS_PER_HOUR) return false;
  const { error: insertError } = await db.from("rate_limit_entries").insert({ user_id: userId, action_type: SITE_READING_ACTION });
  return !insertError;
}

export type SiteReadingAuth =
  | { ok: true; userId: string }
  | { ok: false; status: 401 | 429; code: "sign_in_required" | "rate_limited"; error: string };

/**
 * Vérifie l'appelant puis prend une lecture sur son quota.
 *   getUser : rend l'identifiant de la personne pour ce jeton (auth.getUser), ou null s'il n'est pas valide.
 */
export async function authorizeSiteReading(
  authHeader: string | null,
  deps: { getUser: (token: string) => Promise<string | null>; db: QuotaDb },
): Promise<SiteReadingAuth> {
  const token = bearerToken(authHeader);
  const userId = token ? await deps.getUser(token).catch((): null => null) : null;
  if (!userId) {
    return { ok: false, status: 401, code: "sign_in_required", error: "Connectez-vous pour faire lire un site" };
  }
  if (!(await takeSiteReading(deps.db, userId).catch((): boolean => false))) {
    return { ok: false, status: 429, code: "rate_limited", error: `${SITE_READINGS_PER_HOUR} lectures de sites par heure au plus` };
  }
  return { ok: true, userId };
}
