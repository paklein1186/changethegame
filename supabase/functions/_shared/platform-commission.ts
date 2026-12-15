// Commission de la plateforme sur un paiement à un vendeur (booking-checkout, course-checkout, event-checkout).
// Seule la base la calcule (platform_commission, réglages superadmin) : jamais de taux écrit dans une fonction.
// Sans réponse valable, le paiement est refusé plutôt que de retomber sur un taux deviné.

export type PlatformCommission = {
  /** Taux appliqué, en pourcentage (10 = 10 %). */
  rate: number;
  /** Commission en centimes, pour application_fee_amount. */
  feeCents: number;
  details: Record<string, unknown>;
};

type RpcClient = {
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
};

/** Lit et vérifie la réponse de platform_commission ; lève une erreur si elle est inutilisable. */
export function parsePlatformCommission(raw: unknown, amountCents: number): PlatformCommission {
  const obj = (raw && typeof raw === "object" ? raw : null) as Record<string, unknown> | null;
  const rate = Number(obj?.rate);
  const feeCents = Number(obj?.fee_cents);
  if (!obj || !Number.isFinite(rate) || !Number.isInteger(feeCents) || feeCents < 0 || feeCents > amountCents) {
    throw new Error("Platform commission unavailable");
  }
  const details = obj.details && typeof obj.details === "object" ? obj.details as Record<string, unknown> : {};
  return { rate, feeCents, details };
}

/** Commission (clé de service) du vendeur sur un montant en centimes. */
export async function platformCommission(
  admin: RpcClient,
  sellerUserId: string,
  amountCents: number,
  currency: string,
): Promise<PlatformCommission> {
  const { data, error } = await admin.rpc("platform_commission", {
    p_seller: sellerUserId,
    p_amount_cents: amountCents,
    p_currency: (currency || "EUR").toUpperCase(),
  });
  if (error) throw new Error(`Platform commission unavailable: ${error.message}`);
  return parsePlatformCommission(data, amountCents);
}
