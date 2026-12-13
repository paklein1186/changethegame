import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

// Les réseaux intégrés tiennent dans une seule carte, une ligne par réseau avec son lien (PA, 2026-12-13).
const step = (key: string, done: boolean) => ({ key, done });
const network = (id: string, name: string, profile: boolean) => ({
  journey: "network", context_type: "GUILD", context_id: id, context_name: name, ref_id: null as string | null, ref_name: null as string | null,
  steps: [step("deposited", true), step("validated", true), step("profile", profile), step("first_needs", false)],
  started_at: `2026-12-1${id}`,
});
let rows: any[] = [];
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: async () => ({ data: rows, error: null as unknown }) } }));
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string, o?: any) => (o && "count" in o ? `${k}:${o.count}` : k), i18n: { language: "fr" } }),
}));

import { MyJourneys } from "../MyJourneys";

function show() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter><MyJourneys userId="me" /></MemoryRouter></QueryClientProvider>);
}

describe("MyJourneys", () => {
  it("shows several networks as one card with a row and a link each", async () => {
    rows = [network("1", "Lica", true), network("2", "Ashoka", true), network("3", "Regenerators", false)];
    show();
    expect(await screen.findByText("myJourneys.networks.title")).toBeTruthy();
    expect(screen.getByText("myJourneys.networks.count:3")).toBeTruthy();
    expect(screen.getByText("Lica").closest("a")?.getAttribute("href")).toBe("/guilds/1");
    expect(screen.getAllByText("myJourneys.actions.network.first_needs")).toHaveLength(2);
    expect(screen.getByText("myJourneys.actions.network.profile").closest("a")?.getAttribute("href")).toBe("/guilds/3/settings?tab=identity");
    expect(screen.queryByText("myJourneys.titles.network")).toBeNull();
  });

  it("keeps a single network as its own card", async () => {
    rows = [network("1", "Lica", true)];
    show();
    expect(await screen.findByText("myJourneys.titles.network")).toBeTruthy();
    expect(screen.queryByText("myJourneys.networks.title")).toBeNull();
  });

  it("for a network without quest, offers to create one or to ask the assistant for missions", async () => {
    const noQuest = network("4", "Ashoka", true);
    noQuest.steps[3] = step("first_quest", false);
    rows = [noQuest, network("1", "Lica", true)];
    const writeText = vi.fn(async () => {});
    Object.assign(navigator, { clipboard: { writeText } });
    show();
    const create = await screen.findByText("myJourneys.actions.network.first_quest");
    expect(create.closest("a")?.getAttribute("href")).toBe("/guilds/4/quests/new");
    screen.getByText("myJourneys.networks.askMissionsLabel").click();
    expect(writeText).toHaveBeenCalledWith("myJourneys.networks.askMissions");
    expect(screen.getAllByText("myJourneys.networks.askMissionsLabel")).toHaveLength(1);
  });
});
