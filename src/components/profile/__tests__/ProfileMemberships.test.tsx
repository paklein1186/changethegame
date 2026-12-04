import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ProfileMemberships, type ActiveMembership } from "@/components/profile/ProfileMemberships";

const state = { session: { user: { id: "viewer" } } as unknown, rows: [] as ActiveMembership[] };
const rpc = vi.fn(async () => ({ data: state.rows, error: null as unknown }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ session: state.session }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...(a as [])) } }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o?.date ? `${k} ${o.date}` : k), i18n: { language: "fr" } }) }));

const page = (userId = "u1") => render(
  <QueryClientProvider client={new QueryClient()}><MemoryRouter><ProfileMemberships userId={userId} /></MemoryRouter></QueryClientProvider>,
);

describe("ProfileMemberships", () => {
  it("montre les guildes où la personne est à jour, avec la date de fin", async () => {
    state.rows = [
      { guild_id: "g1", guild_name: "Trois-Tiers", logo_url: null, ends_at: "2027-12-04T00:00:00Z" },
      { guild_id: "g2", guild_name: "Sans fin", logo_url: null, ends_at: null },
    ];
    page();
    expect(await screen.findByText("Trois-Tiers")).toBeTruthy();
    expect(rpc).toHaveBeenCalledWith("profile_active_memberships", { p_user_id: "u1" });
    expect(screen.getByText("Trois-Tiers").closest("a")?.getAttribute("href")).toBe("/guilds/g1");
    expect(screen.getAllByText(/^profileMemberships\.until /)).toHaveLength(1);
  });

  it("ne montre rien sans adhésion, ni aux visiteurs non connectés", async () => {
    state.rows = [];
    const { container, unmount } = page("u2");
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("profile_active_memberships", { p_user_id: "u2" }));
    expect(container.textContent).toBe("");
    unmount();
    rpc.mockClear();
    state.session = null;
    const anon = page("u3");
    expect(anon.container.textContent).toBe("");
    expect(rpc).not.toHaveBeenCalled();
  });
});
