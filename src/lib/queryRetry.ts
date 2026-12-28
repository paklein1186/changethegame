/**
 * Relances des requêtes (react-query) : une requête refusée pour délai dépassé (Postgres 57014) n'est pas relancée,
 * et les autres échecs une seule fois. Avec les trois relances par défaut, chaque requête annulée pendant la
 * saturation de la base du 28/12 repartait trois fois, ce qui entretenait la saturation.
 */
export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return failureCount < 1 && code !== "57014";
}
