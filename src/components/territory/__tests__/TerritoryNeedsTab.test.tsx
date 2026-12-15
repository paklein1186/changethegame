import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TerritoryNeedsPreview, TerritoryNeedsTab } from "../TerritoryNeedsTab";

const { rpc, user } = vi.hoisted(() => ({ rpc: vi.fn(), user: { id: "" as string } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
vi.mock("@/hooks/useCurrentUser", () => ({ useCurrentUser: () => user }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (k: string, o?: unknown) => {
      const p = (o && typeof o === "object" ? o : {}) as Record<string, unknown>;
      return "quest" in p ? `${k}:${p.quest}` : "count" in p ? `${k}:${p.count}` : k;
    },
    i18n: { language: "fr" },
  }),
}));

const need = (id: string, extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  id, title: `Besoin ${id}`, description: null, category: "SKILLS", created_at: "2026-12-10T10:00:00Z",
  quest_id: `q-${id}`, quest_title: `Quête ${id}`, mission_budget_min: null, mission_budget_max: null,
  guild_id: null, guild_name: null, guild_logo_url: null, territory_id: "t1", territory_name: "Yonne", territory_name_i18n: null, ...extra,
});

function renderWith(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter>{ui}</MemoryRouter></QueryClientProvider>);
}

describe("TerritoryNeedsTab", () => {
  beforeEach(() => { rpc.mockReset(); user.id = ""; });

  it("liste les besoins en une requête, chacun menant à sa quête, avec la guilde et le lieu précis", async () => {
    user.id = "u1";
    rpc.mockResolvedValue({
      data: {
        total: 2,
        needs: [
          need("n1", { guild_name: "Guilde du lieu", territory_id: "c2", territory_name: "Joigny" }),
          need("n2", { category: "FUNDING", mission_budget_min: 500, mission_budget_max: 1000 }),
        ],
        categories: [{ category: "SKILLS", count: 1 }, { category: "FUNDING", count: 1 }],
        areas: [{ id: "c2", name: "Joigny", count: 1 }],
      },
      error: null,
    });
    renderWith(<TerritoryNeedsTab territoryId="t1" territoryName="Yonne" />);
    await waitFor(() => expect(screen.getAllByTestId("territory-need")).toHaveLength(2));
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("territory_needs", { p_territory_id: "t1", p_limit: 20, p_offset: 0 });
    const links = screen.getAllByRole("link", { name: /territoryNeeds.help/ });
    expect(links[0].getAttribute("href")).toBe("/quests/q-n1#need-n1");
    expect(screen.getByText("Guilde du lieu")).toBeTruthy();
    expect(screen.getByText("Joigny")).toBeTruthy();
    // Le lieu n'est pas répété quand c'est le territoire lui-même.
    expect(screen.queryByText("Yonne")).toBeNull();
    expect(screen.getByText(/territoryNeeds.budget/)).toBeTruthy();
  });

  it("sans compte, les besoins restent lisibles et « Je peux aider » passe par l'inscription, avec retour au besoin", async () => {
    rpc.mockResolvedValue({ data: { total: 1, needs: [need("n1")], categories: [], areas: [] }, error: null });
    renderWith(<TerritoryNeedsTab territoryId="t1" territoryName="Yonne" />);
    await waitFor(() => expect(screen.getAllByTestId("territory-need")).toHaveLength(1));
    expect(screen.getByText("Besoin n1")).toBeTruthy();
    const href = screen.getByRole("link", { name: /territoryNeeds.help/ }).getAttribute("href") ?? "";
    expect(href.startsWith("/signup?")).toBe(true);
    expect(new URLSearchParams(href.split("?")[1]).get("redirect")).toBe("/quests/q-n1#need-n1");
  });

  it("filtre par catégorie côté base", async () => {
    rpc.mockResolvedValue({
      data: { total: 1, needs: [need("n1")], categories: [{ category: "SKILLS", count: 1 }, { category: "FUNDING", count: 1 }], areas: [] },
      error: null,
    });
    renderWith(<TerritoryNeedsTab territoryId="t1" territoryName="Yonne" />);
    await waitFor(() => expect(screen.getAllByTestId("territory-need")).toHaveLength(1));
    fireEvent.click(screen.getByRole("button", { name: /matchOpportunities.category.FUNDING/ }));
    await waitFor(() => expect(rpc).toHaveBeenLastCalledWith("territory_needs",
      { p_territory_id: "t1", p_limit: 20, p_offset: 0, p_category: "FUNDING" }));
  });

  it("état vide lisible, avec l'invitation à publier pour une personne connectée", async () => {
    user.id = "u1";
    rpc.mockResolvedValue({ data: { total: 0, needs: [], categories: [], areas: [] }, error: null });
    renderWith(<TerritoryNeedsTab territoryId="t1" territoryName="Yonne" />);
    await waitFor(() => expect(screen.getByText("territoryNeeds.empty")).toBeTruthy());
    expect(screen.getByRole("link", { name: "territoryNeeds.publishLink" }).getAttribute("href")).toBe("/work?tab=quests");
  });

  it("sans compte, l'état vide n'invite pas à publier", async () => {
    rpc.mockResolvedValue({ data: { total: 0, needs: [], categories: [], areas: [] }, error: null });
    renderWith(<TerritoryNeedsTab territoryId="t1" territoryName="Yonne" />);
    await waitFor(() => expect(screen.getByText("territoryNeeds.empty")).toBeTruthy());
    expect(screen.queryByText("territoryNeeds.publishLink")).toBeNull();
  });
});

describe("TerritoryNeedsPreview", () => {
  beforeEach(() => { rpc.mockReset(); });

  it("montre 3 besoins au plus et un lien vers l'onglet", async () => {
    rpc.mockResolvedValue({ data: { total: 7, needs: [need("a"), need("b"), need("c")], categories: [], areas: [] }, error: null });
    renderWith(<TerritoryNeedsPreview territoryId="t1" territoryName="Yonne" />);
    await waitFor(() => expect(screen.getAllByTestId("territory-need")).toHaveLength(3));
    expect(rpc).toHaveBeenCalledWith("territory_needs", { p_territory_id: "t1", p_limit: 3, p_offset: 0 });
    expect(screen.getByRole("link", { name: /territoryNeeds.seeAll:7/ }).getAttribute("href")).toBe("/territories/t1?tab=needs");
  });

  it("se cache quand le territoire n'a aucun besoin ouvert", async () => {
    rpc.mockResolvedValue({ data: { total: 0, needs: [], categories: [], areas: [] }, error: null });
    const { container } = renderWith(<TerritoryNeedsPreview territoryId="t1" territoryName="Yonne" />);
    await waitFor(() => expect(rpc).toHaveBeenCalled());
    expect(container.querySelector("section")).toBeNull();
  });
});
