import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

// Un membre avec 120 Coins et Stripe Connect prêt. Toute écriture directe de table est notée.
const sb = vi.hoisted(() => {
  const writes: { table: string; op: string; payload: unknown }[] = [];
  const rpc = vi.fn().mockResolvedValue({
    data: { id: "w1", status: "pending", amount_tokens: 120, amount_fiat: 120, currency: "EUR" },
    error: null,
  });
  const rows: Record<string, unknown> = {
    profiles: { stripe_onboarding_complete: true },
  };
  const from = (table: string) => {
    const result = { data: rows[table] ?? [], error: null as unknown };
    const builder: Record<string, unknown> = new Proxy({}, {
      get: (_t, prop: string) => {
        if (prop === "then") return (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(result).then(ok, ko);
        if (["insert", "update", "upsert", "delete"].includes(prop)) {
          return (payload: unknown) => { writes.push({ table, op: prop, payload }); return builder; };
        }
        return () => builder;
      },
    });
    return builder;
  };
  return { writes, rpc, from };
});

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: sb.from, rpc: sb.rpc, functions: { invoke: vi.fn().mockResolvedValue({ data: null, error: null }) } },
}));
vi.mock("@/lib/profileBalances", () => ({
  fetchBalancesIfMine: vi.fn().mockResolvedValue({ credits_balance: 0, coins_balance: 120, ctg_balance: 0, biopoints_balance: 0 }),
  fetchMyBalances: vi.fn().mockResolvedValue({ credits_balance: 0, coins_balance: 120, ctg_balance: 0, biopoints_balance: 0 }),
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ session: { user: { id: "u1" } } }) }));
vi.mock("@/hooks/usePlanLimits", () => ({
  usePlanLimits: () => ({
    userCredits: 0, userLevel: 1, userXp: 0,
    plan: { planName: "Free", planCode: "FREE", monthlyIncludedCredits: 0, commissionDiscountPercent: 0 },
  }),
}));
vi.mock("@/hooks/useCoinsRate", () => ({
  useCoinsRate: () => ({ rate: 1, coinsPerEur: 1, toEur: (c: number) => c.toFixed(2), toCoins: (e: number) => e }),
}));
vi.mock("@/hooks/usePersona", () => ({ usePersona: () => ({ persona: null as string | null }) }));
vi.mock("@/components/onboarding/EconomyOnboarding", () => ({
  EconomyModal: (): null => null,
  useEconomyModal: () => ({ open: false, close: () => {}, mode: "full", openIfNeeded: () => {} }),
}));
vi.mock("@/components/onboarding/ContextualHint", () => ({
  SectionBanner: (): null => null,
  HintTooltip: (): null => null,
  HINTS: { banners: { walletFirst: {} }, tooltips: { creditFade: {}, ctgToken: {}, shares: {} } },
}));
vi.mock("@/components/CTGWalletSection", () => ({ CTGWalletSection: (): null => null }));
vi.mock("@/components/ctg/BountyBoard", () => ({ BountyBoard: (): null => null }));
vi.mock("@/components/giveback/GiveBackHistory", () => ({ GiveBackHistory: (): null => null }));
vi.mock("@/components/TransferCreditsDialog", () => ({ TransferCreditsDialog: (): null => null }));

import i18n from "@/i18n/config";
import fr from "@/i18n/fr.json";
import { WalletTab } from "../WalletTab";

describe("Portefeuille › retrait de Coins", () => {
  const initial = i18n.language;
  beforeAll(() => i18n.changeLanguage("fr"));
  afterAll(() => i18n.changeLanguage(initial));

  it("demande un retrait par request_coin_withdrawal avec un nombre de Coins, sans écrire de table", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <WalletTab />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: fr.uiWalletTab.fiatCoins }));
    const withdraw = await screen.findByRole("button", { name: fr.uiWalletTab.withdrawToBank });
    await waitFor(() => expect(withdraw).not.toBeDisabled());
    fireEvent.click(withdraw);

    await waitFor(() => expect(sb.rpc).toHaveBeenCalledTimes(1));
    expect(sb.rpc).toHaveBeenCalledWith("request_coin_withdrawal", { p_amount_tokens: 120 });
    expect(typeof sb.rpc.mock.calls[0][1].p_amount_tokens).toBe("number");
    expect(Object.keys(sb.rpc.mock.calls[0][1])).toEqual(["p_amount_tokens"]);
    expect(sb.writes).toEqual([]);
  });
});
