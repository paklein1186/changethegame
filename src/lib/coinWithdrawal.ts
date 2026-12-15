// Retrait de Coins en euros (migration 20270119140000_coins_withdrawal_guard.sql).
// L'écran n'envoie qu'un nombre de Coins : la base calcule les euros au taux de référence, réserve le solde et
// crée la demande, qu'un admin de la plateforme approuve avant le virement. Jamais de montant en euros ici.

export type CoinWithdrawal = { id: string; status: string; amount_tokens: number; amount_fiat: number; currency: string };

type RpcClient = {
  rpc: (fn: "request_coin_withdrawal", args: { p_amount_tokens: number }) => PromiseLike<{
    data: unknown;
    error: { message?: string } | null;
  }>;
};

/** Une demande créée (withdrawal), ou le refus de la base (errorKey traduisible, sinon message brut). */
export type CoinWithdrawalResult = {
  ok: boolean;
  withdrawal: CoinWithdrawal | null;
  errorKey: string | null;
  message: string;
};

/** Les refus que la base nomme (coin_withdrawal.xxx) et que l'écran sait traduire. */
export const WITHDRAWAL_ERROR_CODES = [
  "insufficient_balance",
  "below_minimum",
  "connect_required",
  "rate_missing",
  "invalid_amount",
] as const;

export function withdrawalErrorKey(message: string | undefined | null): string | null {
  const code = /coin_withdrawal\.([a-z_]+)/.exec(message ?? "")?.[1];
  return code && (WITHDRAWAL_ERROR_CODES as readonly string[]).includes(code) ? `uiWalletTab.withdrawalError.${code}` : null;
}

/** Les statuts d'une demande, du dépôt au virement. */
export const WITHDRAWAL_STATUSES = ["pending", "approved", "processing", "completed", "rejected", "failed"] as const;

export function withdrawalStatusKey(status: string): string | null {
  return (WITHDRAWAL_STATUSES as readonly string[]).includes(status) ? `uiWalletTab.withdrawalStatus.${status}` : null;
}

export async function requestCoinWithdrawal(client: RpcClient, coins: number): Promise<CoinWithdrawalResult> {
  const { data, error } = await client.rpc("request_coin_withdrawal", { p_amount_tokens: coins });
  if (error || !data) {
    const message = error?.message ?? "";
    return { ok: false, withdrawal: null, errorKey: withdrawalErrorKey(message), message };
  }
  const raw = data as Record<string, unknown>;
  return {
    ok: true,
    errorKey: null,
    message: "",
    withdrawal: {
      id: String(raw.id),
      status: String(raw.status ?? "pending"),
      amount_tokens: Number(raw.amount_tokens),
      amount_fiat: Number(raw.amount_fiat),
      currency: String(raw.currency ?? "EUR"),
    },
  };
}
