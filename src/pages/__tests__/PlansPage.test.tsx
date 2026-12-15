import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

// Offre du 2026-12-15 telle que la base la renvoie ; une personne sociétaire, admin d'une organisation sans abonnement.
const sb = vi.hoisted(() => {
  const plan = (over: Record<string, unknown>) => ({
    id: String(over.code), name: over.code, monthly_price_amount: 0, yearly_price_amount: null as number | null, monthly_price_currency: "EUR",
    price_per_seat: false, min_seats: 1, member_discount_percent: 0, is_public: true, free_quests_per_week: 10,
    max_guilds_created: null as number | null, max_courses: null as number | null, monthly_included_credits: 200, commission_discount_percentage: 0,
    monthly_agent_interactions: 0, ...over,
  });
  const plans = [
    plan({ code: "CATALYST", is_public: false, monthly_price_amount: 39 }),
    plan({ code: "TERRITORY_BUILDER", name: "Territoire", monthly_price_amount: 199, yearly_price_amount: 1990, member_discount_percent: 20 }),
    plan({ code: "STRUCTURE", monthly_price_amount: 12, yearly_price_amount: 120, price_per_seat: true, min_seats: 3, member_discount_percent: 20 }),
    plan({ code: "PRO", monthly_price_amount: 29, yearly_price_amount: 290, member_discount_percent: 20 }),
    plan({ code: "FREE", free_quests_per_week: 2, max_guilds_created: 1, max_courses: 1, monthly_included_credits: 20 }),
  ];
  const payers = [{
    entity_type: "company", entity_id: "0b7c2a3e-1111-4222-8333-944455556666", name: "Atelier", holds_shares: false,
    subscription_id: null as string | null, seats: null as number | null, seats_used: null as number | null,
    billing_interval: null as string | null, valid_until: null as string | null, member_discount: null as boolean | null,
  }];
  const rpc = vi.fn((name: string) => Promise.resolve({ data: name === "my_structure_payers" ? payers : null, error: null }));
  const from = () => ({ select: () => Promise.resolve({ data: plans, error: null }) });
  const callFunction = vi.fn().mockResolvedValue({ data: { url: "https://checkout.stripe.test/s" }, error: null });
  return { rpc, from, callFunction };
});

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: sb.from, rpc: sb.rpc, functions: { invoke: vi.fn().mockResolvedValue({ data: null, error: null }) } },
}));
vi.mock("@/components/PageShell", () => ({ PageShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/lib/callFunction", () => ({ callFunction: sb.callFunction }));
vi.mock("@/hooks/usePlanLimits", () => ({
  usePlanLimits: () => ({
    usage: { plan: { code: "FREE" }, source: "free", has_stripe_subscription: false, valid_until: null as string | null, seat_entity: null as unknown },
    isCooperativeMember: true,
    refresh: vi.fn(),
  }),
}));

import i18n from "@/i18n/config";
import fr from "@/i18n/fr.json";
import PlansPage from "../PlansPage";

const renderPage = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <PlansPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

describe("Page des plans", () => {
  const initial = i18n.language;
  beforeAll(() => i18n.changeLanguage("fr"));
  afterAll(() => i18n.changeLanguage(initial));
  beforeEach(() => { sb.callFunction.mockClear(); vi.spyOn(window, "open").mockImplementation(() => null); });

  it("montre la base gratuite et les trois plans payants, pas les anciens", async () => {
    renderPage();
    for (const code of ["FREE", "PRO", "STRUCTURE", "TERRITORY_BUILDER"] as const) {
      expect(await screen.findByRole("heading", { name: fr.plansOffer.names[code] })).toBeInTheDocument();
    }
    expect(screen.queryByRole("heading", { name: "CATALYST" })).not.toBeInTheDocument();
    expect(screen.getByText(fr.plansOffer.features.guildsJoinedUnlimited)).toBeInTheDocument();
    // Prix sociétaire affiché pour une personne sociétaire.
    expect(screen.getAllByText(/Prix sociétaire/).length).toBeGreaterThan(0);
  });

  it("souscrit avec le code du plan et l'intervalle, jamais un identifiant de prix", async () => {
    renderPage();
    await screen.findByRole("heading", { name: fr.plansOffer.names.PRO });
    fireEvent.click(screen.getByRole("radio", { name: /À l'année/ }));
    fireEvent.click(screen.getAllByRole("button", { name: fr.plansOffer.subscribe })[0]);
    await waitFor(() => expect(sb.callFunction).toHaveBeenCalledWith("create-checkout", { mode: "subscription", planCode: "PRO", interval: "year" }));
  });

  it("Structure : l'organisation payeuse et les sièges", async () => {
    renderPage();
    const button = await screen.findByRole("button", { name: fr.plansOffer.subscribeStructure });
    await waitFor(() => expect(button).not.toBeDisabled());
    fireEvent.click(button);
    await waitFor(() => expect(sb.callFunction).toHaveBeenCalledWith("create-checkout", {
      mode: "subscription", planCode: "STRUCTURE", interval: "month", seats: 3,
      payerType: "company", payerId: "0b7c2a3e-1111-4222-8333-944455556666",
    }));
  });
});
