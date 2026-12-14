import { describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

let rpcResult: { data: unknown; error: unknown } = { data: [], error: null };
const tables: Record<string, Record<string, unknown>[]> = {};

// Une requête PostgREST minimale : chaque filtre rend la même chaîne, l'attente rend la table entière.
const chain = (table: string): any => {
  const result = { data: tables[table] ?? [], error: null as unknown };
  const q: any = { then: (ok: (v: unknown) => unknown) => Promise.resolve(result).then(ok) };
  for (const m of ["select", "not", "order", "eq", "in"]) q[m] = () => q;
  return q;
};

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: async () => rpcResult, from: (t: string) => chain(t) },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string) => k, i18n: { language: "fr" } }),
}));

import { fetchQuestEntityLinks } from "@/hooks/useQuestEntityLinks";
import { EntityQuestLinks, QuestLinkedEntities } from "../QuestLinkBlocks";

const row = (o: Record<string, unknown>) => ({
  link_id: "l1", quest_id: "q1", quest_title: "École", entity_type: "COMPANY", entity_id: "c1", name: "Ferme",
  logo_url: null as string | null, link_type: "partner", state: "validated", requested_by: "guild", created_at: "2026-12-14", ...o,
});

function show(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter>{ui}</MemoryRouter></QueryClientProvider>);
}

describe("QuestLinkedEntities", () => {
  it("montre les liens validés et non confirmés, avec la mention, jamais une demande en attente", async () => {
    rpcResult = { data: [
      row({ link_id: "a", name: "Coopérative" }),
      row({ link_id: "b", name: "Ferme à revendiquer", state: "unconfirmed" }),
      row({ link_id: "c", name: "Organisation sollicitée", state: "pending" }),
    ], error: null };
    show(<QuestLinkedEntities questId="q1" />);
    expect(await screen.findByText("Coopérative")).toBeTruthy();
    expect(screen.getByText("Ferme à revendiquer")).toBeTruthy();
    expect(screen.getAllByText("questLinks.unconfirmed")).toHaveLength(1);
    expect(screen.queryByText("Organisation sollicitée")).toBeNull();
  });
});

describe("EntityQuestLinks", () => {
  it("dans les réglages, une proposition de la quête s'accepte ou se refuse ; une non confirmée n'a pas de bouton", async () => {
    rpcResult = { data: [
      row({ link_id: "a", quest_title: "Quête A", state: "pending" }),
      row({ link_id: "b", quest_title: null, state: "pending", link_type: "sponsor" }),
    ], error: null };
    show(<EntityQuestLinks entityType="COMPANY" entityId="c1" manage />);
    expect(await screen.findByText("Quête A")).toBeTruthy();
    expect(screen.getByText("questLinks.hiddenQuest")).toBeTruthy();
    expect(screen.getAllByText("questLinks.actions.accept")).toHaveLength(2);
    expect(screen.getAllByText("questLinks.actions.decline")).toHaveLength(2);
  });

  it("sur la page publique, rien sans lien visible", async () => {
    rpcResult = { data: [row({ state: "pending" })], error: null };
    const { container } = show(<EntityQuestLinks entityType="COMPANY" entityId="c1" />);
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(container.textContent).toBe("");
  });
});

describe("fetchQuestEntityLinks", () => {
  it("lit la table tant que la base n'a pas la fonction, sans inventer l'état non confirmé", async () => {
    rpcResult = { data: null, error: { code: "PGRST202", message: "missing" } };
    tables.guild_entity_links = [
      { id: "l1", quest_id: "q1", entity_type: "COMPANY", entity_id: "c1", link_type: "funder", status: "pending", requested_by: "guild", ends_at: null, created_at: "x" },
      { id: "l2", quest_id: "q1", entity_type: "GUILD", entity_id: "g9", link_type: "partner", status: "validated", requested_by: "guild", ends_at: null, created_at: "y" },
    ];
    tables.companies = [{ id: "c1", name: "Ferme", logo_url: null }];
    tables.guilds = [];
    tables.quests = [{ id: "q1", title: "École" }];
    const links = await fetchQuestEntityLinks({ questId: "q1" });
    expect(links.map((l) => `${l.name}:${l.state}:${l.quest_title}`)).toEqual(["Ferme:pending:École"]);
  });

  it("transmet toute autre erreur", async () => {
    rpcResult = { data: null, error: { code: "42501", message: "denied" } };
    await expect(fetchQuestEntityLinks({ entityType: "GUILD", entityId: "g1" })).rejects.toMatchObject({ code: "42501" });
  });
});
