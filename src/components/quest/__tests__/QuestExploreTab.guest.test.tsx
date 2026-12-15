import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { QuestExploreTab } from "../QuestExploreTab";

// La page d'une quête montre ses besoins à un visiteur sans compte, en lecture seule (PA, 2026-12-15).
const { from } = vi.hoisted(() => {
  const chain: Record<string, unknown> = {};
  for (const m of ["select", "eq", "in", "not", "limit"]) chain[m] = () => chain;
  chain.maybeSingle = async (): Promise<{ data: unknown; error: unknown }> => ({ data: null, error: null });
  chain.then = (resolve: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(resolve);
  return { from: vi.fn(() => chain) };
});

vi.mock("@/integrations/supabase/client", () => ({ supabase: { from, functions: { invoke: vi.fn() } } }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string) => k, i18n: { language: "fr" } }) }));
vi.mock("@/components/feed/NewsSection", () => ({ NewsSection: (): null => null }));
vi.mock("@/components/quest/QuestCoHosts", () => ({ QuestHostsDisplay: (): null => null, QuestCoHostsManager: (): null => null }));
vi.mock("@/components/trust/TopTrustedMembers", () => ({ TopTrustedMembers: (): null => null }));
vi.mock("@/components/UserSearchInput", () => ({ UserSearchInput: (): null => null }));
vi.mock("@/components/guild/ExternalLinksPanel", () => ({ ExternalLinksPanel: (): null => null }));
vi.mock("@/components/quest/QuestProposals", () => ({ QuestProposals: () => <div data-testid="proposals" /> }));
vi.mock("@/components/quest/QuestNeedsManager", () => ({
  QuestNeedsManager: (p: { questId: string; readOnly?: boolean }) => <div data-testid="needs" data-quest={p.questId} data-readonly={String(!!p.readOnly)} />,
}));

function renderTab(isLoggedIn: boolean) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <QuestExploreTab
          quest={{ id: "q1", title: "Quête", created_by_user_id: "owner", credit_reward: 0 }}
          participants={[]} resolvedHosts={[]} topics={[]} territories={[]}
          currentUser={{ id: isLoggedIn ? "u1" : "" }}
          isOwner={false} isParticipant={false} isCollaborator={false}
          isLoggedIn={isLoggedIn} canInvite={false}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("QuestExploreTab sans compte", () => {
  it("montre les besoins en lecture seule, sans les propositions, avec l'inscription qui ramène à la quête", () => {
    renderTab(false);
    const needs = screen.getByTestId("needs");
    expect(needs.getAttribute("data-quest")).toBe("q1");
    expect(needs.getAttribute("data-readonly")).toBe("true");
    expect(screen.queryByTestId("proposals")).toBeNull();
    const href = screen.getByRole("link", { name: "questActivity.needsGuestLogin" }).getAttribute("href") ?? "";
    expect(href.startsWith("/signup?")).toBe(true);
    expect(new URLSearchParams(href.split("?")[1]).get("redirect")).toBe("/quests/q1");
  });

  it("connecté, garde le bloc complet (besoins et propositions)", () => {
    renderTab(true);
    expect(screen.getByTestId("proposals")).toBeTruthy();
    expect(screen.queryByTestId("needs")).toBeNull();
  });
});
