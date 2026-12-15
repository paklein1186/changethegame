import { describe, expect, it, vi } from "vitest";
import { requestCoinWithdrawal, withdrawalErrorKey, withdrawalStatusKey, WITHDRAWAL_ERROR_CODES, WITHDRAWAL_STATUSES } from "../coinWithdrawal";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";

describe("retrait de Coins", () => {
  it("n'envoie qu'un nombre de Coins, jamais d'euros", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: { id: "w1", status: "pending", amount_tokens: 40, amount_fiat: 20, currency: "EUR" },
      error: null,
    });
    const result = await requestCoinWithdrawal({ rpc }, 40);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("request_coin_withdrawal", { p_amount_tokens: 40 });
    expect(JSON.stringify(rpc.mock.calls[0][1])).not.toMatch(/fiat|eur/i);
    expect(result).toEqual({
      ok: true,
      errorKey: null,
      message: "",
      withdrawal: { id: "w1", status: "pending", amount_tokens: 40, amount_fiat: 20, currency: "EUR" },
    });
  });

  it("rend les euros calculés par la base", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { id: "w2", amount_tokens: "10", amount_fiat: "12.50" }, error: null });
    const result = await requestCoinWithdrawal({ rpc }, 10);
    expect(result.withdrawal?.amount_fiat).toBe(12.5);
  });

  it("traduit les refus nommés par la base", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: "coin_withdrawal.insufficient_balance" } });
    expect(await requestCoinWithdrawal({ rpc }, 999)).toEqual({
      ok: false,
      withdrawal: null,
      errorKey: "uiWalletTab.withdrawalError.insufficient_balance",
      message: "coin_withdrawal.insufficient_balance",
    });
    expect(withdrawalErrorKey("permission denied")).toBeNull();
    expect(withdrawalErrorKey("coin_withdrawal.unknown_thing")).toBeNull();
  });

  it("chaque refus et chaque statut a son texte en français et en anglais", () => {
    for (const dict of [fr, en] as unknown as { uiWalletTab: Record<string, Record<string, string> & string> }[]) {
      for (const code of WITHDRAWAL_ERROR_CODES) expect(dict.uiWalletTab.withdrawalError[code], code).toBeTruthy();
      for (const status of WITHDRAWAL_STATUSES) expect(dict.uiWalletTab.withdrawalStatus[status], status).toBeTruthy();
      expect(dict.uiWalletTab.withdrawalRequestedDetail).toMatch(/\{\{coins\}\}.*\{\{eur\}\}/);
    }
    expect(withdrawalStatusKey("failed")).toBe("uiWalletTab.withdrawalStatus.failed");
    expect(withdrawalStatusKey("bizarre")).toBeNull();
  });
});
