// Versement d'un retrait de Coins (process-gameb-withdrawal) : qui peut le déclencher, et quand un échec Stripe
// permet de rendre les Coins sans risque de payer deux fois.

export type WithdrawalCaller = { kind: "server" } | { kind: "admin"; userId: string };

export function bearerToken(header: string | null): string | null {
  const match = /^Bearer\s+(\S+)$/i.exec(header ?? "");
  return match?.[1] ?? null;
}

/**
 * Le serveur (clé de service) ou un admin de la plateforme (admin ou superadmin), vérifié à partir du JWT de
 * l'appelant. Tout autre compte est refusé : un membre ne déclenche jamais le virement de sa propre demande.
 */
export async function authorizeWithdrawalCaller(
  token: string | null,
  deps: {
    serviceKey: string;
    userIdFromToken: (token: string) => Promise<string | null>;
    hasRole: (userId: string, role: "admin" | "superadmin") => Promise<boolean>;
  },
): Promise<WithdrawalCaller | null> {
  if (!token) return null;
  if (deps.serviceKey && token === deps.serviceKey) return { kind: "server" };
  const userId = await deps.userIdFromToken(token);
  if (!userId) return null;
  if ((await deps.hasRole(userId, "admin")) || (await deps.hasRole(userId, "superadmin"))) {
    return { kind: "admin", userId };
  }
  return null;
}

/** Montant Stripe en centimes, à partir des euros relus en base. */
export function withdrawalAmountCents(amountFiat: unknown): number | null {
  const n = typeof amountFiat === "string" ? Number(amountFiat) : typeof amountFiat === "number" ? amountFiat : NaN;
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n * 100);
}

/**
 * Vrai quand Stripe a répondu par un refus : aucun virement n'est parti, on peut rendre les Coins.
 * Faux quand on ne sait pas (coupure réseau, erreur 5xx, clé d'idempotence déjà vue) : le virement a pu partir,
 * la demande reste « processing » pour qu'un admin vérifie dans Stripe avant de la clore.
 */
export function stripeFailureIsDefinitive(error: unknown): boolean {
  const e = error as { type?: string; statusCode?: number } | null;
  if (!e || typeof e !== "object") return false;
  if (e.type === "StripeIdempotencyError") return false;
  if (["StripeCardError", "StripeInvalidRequestError", "StripePermissionError", "StripeAuthenticationError", "StripeRateLimitError"].includes(e.type ?? "")) {
    return true;
  }
  return typeof e.statusCode === "number" && e.statusCode >= 400 && e.statusCode < 500 && e.statusCode !== 409;
}
