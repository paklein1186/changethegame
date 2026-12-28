import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import "@/i18n/config";
import i18n from "i18next";

const { rpc, lineage } = vi.hoisted(() => ({
  rpc: vi.fn(),
  lineage: { can_reprise: true, is_reprise: false, what_changes: null as string | null, source: null as unknown, count: 0, reprises: [] as unknown[] },
}));
vi.mock("@/integrations/supabase/client", () => {
  const rows = (table: string) => table === "guild_members"
    ? [{ role: "MEMBER", guilds: { id: "g1", name: "Réseau", is_draft: false, is_deleted: false } }] : [];
  const from = (table: string) => ({ select: () => ({ eq: async () => ({ data: rows(table), error: null as unknown }) }) });
  return { supabase: { rpc, from } };
});
vi.mock("@/components/viewAs/ViewAsContext", () => ({ useDataClient: () => ({ client: { rpc }, key: (k: unknown[]) => k }) }));
vi.mock("@/hooks/useSupabaseData", () => ({ useTerritories: () => ({ data: [{ id: "t1", name: "Yonne" }] }) }));
vi.mock("@/components/AddTerritoryDialog", () => ({ AddTerritoryDialog: (): null => null }));
vi.mock("@/hooks/useFollow", () => ({ autoFollowEntity: vi.fn() }));
vi.mock("@/components/plans/PlanExtraDialog", () => ({ usePlanExtraGate: () => ({ handleError: () => false, dialog: null as unknown }) }));
vi.mock("@/hooks/useGuildMembership", () => ({ guildDuesErrorKey: (): string | null => null }));

import { QuestReprise } from "@/components/quest/QuestReprise";

const show = (canReprise = true) => render(
  <QueryClientProvider client={new QueryClient()}><MemoryRouter><QuestReprise questId="q1" userId="u1" canReprise={canReprise} /></MemoryRouter></QueryClientProvider>);

describe("QuestReprise", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("fr");
    Object.assign(lineage, { can_reprise: true, is_reprise: false, count: 0, reprises: [] });
    rpc.mockReset().mockImplementation(async (name: string) => ({ error: null, data: name === "quest_lineage" ? { ...lineage }
      : name === "quest_reprise_form" ? { title: "Jardin", tasks: [{ id: "s1", title: "Terrain" }, { id: "s2", title: "Clôture" }], needs: [], resources: [], has_cadre: true }
      : { proposal_id: "p1" } }));
  });

  it("propose à une guilde dont on est membre, avec ce qu'on a gardé", async () => {
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Reprendre chez moi" }));
    const submit = await screen.findByRole("button", { name: "Créer le brouillon" });
    expect(submit).toBeDisabled();
    fireEvent.click(await screen.findByLabelText("Clôture"));
    fireEvent.change(screen.getByLabelText("Qu'est-ce qui change chez vous ?"), { target: { value: "En ville" } });
    fireEvent.change(screen.getByLabelText("Où ?"), { target: { value: "Yon" } });
    fireEvent.click(await screen.findByRole("button", { name: "Yonne" }));
    await screen.findByRole("option", { name: "Réseau" });
    fireEvent.change(screen.getByLabelText("Qui porte la quête ?"), { target: { value: "GUILD:g1" } });
    fireEvent.click(screen.getByRole("button", { name: "Proposer à la guilde" }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("reprise_quest", {
      p_source_id: "q1", p_title: "Jardin", p_territory_id: "t1", p_what_changes: "En ville", p_carrier_type: "GUILD", p_carrier_id: "g1",
      p_task_ids: ["s1"], p_need_ids: [], p_resource_ids: [], p_cadre: true,
    }));
  });

  it("sans droit de reprendre, montre la filiation mais pas le bouton", async () => {
    Object.assign(lineage, { is_reprise: true, what_changes: "En ville", count: 2 });
    show(false);
    expect(await screen.findByText("Inspirée d'une autre quête")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reprise 2 fois" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reprendre chez moi" })).toBeNull();
  });
});
