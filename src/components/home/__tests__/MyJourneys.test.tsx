import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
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
const skips: Record<string, string>[] = [];
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: async () => ({ data: rows, error: null as unknown }),
    from: () => ({
      insert: (row: Record<string, string>) => ({
        select: async () => { skips.push(row); return { data: [{ step_key: row.step_key }], error: null as unknown }; },
      }),
    }),
  },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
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
    rows = [network("1", "Lica", false), network("2", "Ashoka", false), network("3", "Regenerators", false)];
    show();
    expect(await screen.findByText("myJourneys.networks.title")).toBeTruthy();
    expect(screen.getByText("myJourneys.networks.count:3")).toBeTruthy();
    expect(screen.getByText("Lica").closest("a")?.getAttribute("href")).toBe("/guilds/1");
    const profile = screen.getAllByText("myJourneys.actions.network.profile");
    expect(profile).toHaveLength(3);
    expect(profile.map((a) => a.closest("a")?.getAttribute("href"))).toContain("/guilds/3/settings?tab=identity");
    // Les besoins sont facultatifs : jamais proposés comme prochaine étape.
    expect(screen.queryByText("myJourneys.actions.network.first_needs")).toBeNull();
    expect(screen.queryByText("myJourneys.titles.network")).toBeNull();
  });

  it("keeps a single network as its own card, with optional steps marked", async () => {
    rows = [network("1", "Lica", false)];
    show();
    expect(await screen.findByText("myJourneys.titles.network")).toBeTruthy();
    expect(screen.queryByText("myJourneys.networks.title")).toBeNull();
    expect(screen.getByText("myJourneys.progress")).toBeTruthy();
    expect(screen.getAllByText("myJourneys.optional")).toHaveLength(1);
  });

  it("hides a network once only optional steps remain", async () => {
    rows = [network("1", "Lica", true)];
    const { container } = show();
    await new Promise((r) => setTimeout(r, 50));
    expect(container.textContent).toBe("");
  });

  it("offers to ask the assistant for missions when a network has no quest yet", async () => {
    const noQuest = network("4", "Ashoka", false);
    noQuest.steps[3] = step("first_quest", false);
    rows = [noQuest, network("1", "Lica", false)];
    const writeText = vi.fn(async () => {});
    Object.assign(navigator, { clipboard: { writeText } });
    show();
    (await screen.findByText("myJourneys.networks.askMissionsLabel")).click();
    expect(writeText).toHaveBeenCalledWith("myJourneys.networks.askMissions");
    expect(screen.getAllByText("myJourneys.networks.askMissionsLabel")).toHaveLength(1);
  });

  // Une initiative sans image à proposer (PA, 2026-12-13) : on passe l'étape, la carte ne reste pas à l'écran.
  const initiative = (picture: { done: boolean; skipped?: boolean }) => ({
    journey: "initiative", context_type: "QUEST", context_id: "q1", context_name: "École-hackathon", ref_id: null as string | null, ref_name: null as string | null,
    steps: [{ key: "presentation", done: true }, { key: "picture", ...picture }, { key: "first_need", done: false }, { key: "team", done: false }],
    started_at: "2026-12-13",
  });

  it("lets the person skip a step, written as their own choice only", async () => {
    rows = [initiative({ done: false })];
    show();
    await screen.findByText("myJourneys.titles.initiative");
    // L'étape en cours (l'image) se passe par le bouton visible à côté de son action, pas au survol.
    expect(screen.getByText("myJourneys.skipThis")).toBeTruthy();
    fireEvent.click(screen.getByText("myJourneys.skipThis"));
    await waitFor(() => expect(skips).toHaveLength(1));
    expect(skips[0]).toEqual({ journey: "initiative", context_key: "q1", step_key: "picture" });
  });

  it("hides an initiative once its remaining required steps are skipped", async () => {
    rows = [initiative({ done: false, skipped: true })];
    const { container } = show();
    await new Promise((r) => setTimeout(r, 50));
    expect(container.textContent).toBe("");
  });
});
