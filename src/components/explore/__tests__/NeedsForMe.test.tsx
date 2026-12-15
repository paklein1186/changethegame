import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";

const Where = () => { const l = useLocation(); return <div data-testid="where">{l.pathname + l.search}</div>; };
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

let confirmedCount = 0;
let opportunities: Record<string, unknown>[] = [];
let needForMatch: string | null = null;
const rpcCalls: { fn: string; args: Record<string, unknown> }[] = [];

const row = (id: string, quest: string, need: string, extra: Record<string, unknown> = {}) => ({
  match_id: id, direction: "you_can_help", quest_id: quest, quest_title: `Quête ${quest}`, need_label: need,
  need_kind: "explicit", need_category: "SKILLS", helper_type: "profile", helper_id: "u1", helper_name: "Moi",
  helper_avatar: null as string | null, capability_id: null as string | null, capability_label: "Animation", capability_status: "confirmed",
  reason_fr: null as string | null, reason_en: null as string | null, score: 0.8, territory_names: ["Namur"], my_verdict: null as string | null, ...extra,
});

vi.mock("@/integrations/supabase/client", () => {
  const chain = (result: () => unknown) => {
    const c: any = {};
    for (const m of ["select", "eq", "in", "order"]) c[m] = () => c;
    c.then = (ok: (v: unknown) => unknown) => Promise.resolve(result()).then(ok);
    return c;
  };
  return {
    supabase: {
      from: (table: string) => chain(() => (
        table === "capabilities" ? { count: confirmedCount, data: [] as unknown[], error: null as unknown }
          : table === "quest_participants" ? { data: [{ quest_id: "q2", access_level: "contributeur" }, { quest_id: "q3", access_level: "suivi" }], error: null }
            : { data: [], error: null })),
      rpc: async (fn: string, args: Record<string, unknown>) => {
        rpcCalls.push({ fn, args });
        return { data: fn === "get_opportunities" ? opportunities : fn === "opportunity_quest_need" ? needForMatch : null, error: null as unknown };
      },
    },
  };
});
vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => {} },
  useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o && typeof o === "object" ? `${k}:${JSON.stringify(o)}` : k), i18n: { language: "fr" } }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { NeedsForMe } from "@/components/explore/NeedsForMe";

const renderView = (onWiden = vi.fn()) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter><NeedsForMe userId="u1" onWiden={onWiden} /></MemoryRouter>
  </QueryClientProvider>,
);

describe("Besoins › Pour moi", () => {
  beforeEach(() => { rpcCalls.length = 0; confirmedCount = 0; opportunities = []; needForMatch = null; });

  it("« Je peux aider » sur un besoin écrit ouvre le formulaire de réponse (fiche d'apport)", async () => {
    confirmedCount = 1;
    needForMatch = "n9";
    opportunities = [row("a", "q1", "Animer un atelier")];
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={["/explore"]}>
          <Routes>
            <Route path="/explore" element={<><NeedsForMe userId="u1" onWiden={vi.fn()} /><Where /></>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    fireEvent.click(await screen.findByText("matchOpportunities.iCanHelp"));
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/explore?tab=needs&scope=all&offer=n9"));
    expect(rpcCalls).toContainEqual({ fn: "opportunity_quest_need", args: { p_match_id: "a" } });
    expect(rpcCalls.some((c) => c.fn === "set_opportunity_feedback")).toBe(false);
  });

  it("sans compétence confirmée, invite à les confirmer sur l'écran existant", async () => {
    opportunities = [row("a", "q1", "Animer", { capability_status: "inferred" })];
    const onWiden = vi.fn();
    renderView(onWiden);
    const link = await screen.findByRole("link", { name: "needsExplore.forMe.confirmSkills" });
    expect(link.getAttribute("href")).toBe("/users/u1?tab=competences");
    expect(screen.getByText('needsExplore.forMe.awaiting:{"count":1}')).toBeTruthy();
    expect(screen.queryByText("Quête q1")).toBeNull();
    fireEvent.click(screen.getByText("needsExplore.widenAll"));
    expect(onWiden).toHaveBeenCalledWith("all");
  });

  it("montre les quêtes et leurs besoins rejoints par une compétence confirmée, l'équipe d'abord", async () => {
    confirmedCount = 2;
    opportunities = [
      row("a", "q1", "Animer un atelier"),
      row("b", "q2", "Un lieu", { need_kind: "implied" }),
      row("c", "q3", "Comptabilité", { capability_status: "inferred" }),
    ];
    renderView();
    await screen.findByText("Quête q2");
    expect(rpcCalls.find((c) => c.fn === "get_opportunities")?.args).toMatchObject({ p_scope: "me", p_guild_id: null });
    const titles = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(titles).toEqual(["Quête q2", "Quête q1"]);
    expect(screen.getByText("needsExplore.forMe.inTeam")).toBeTruthy();
    expect(screen.getByText("matchOpportunities.implied")).toBeTruthy();
    expect(screen.queryByText("Quête q3")).toBeNull();
  });

  it("« Je peux aider » et « Ne plus voir » passent par le retour personnel sur le rapprochement", async () => {
    confirmedCount = 1;
    opportunities = [row("a", "q1", "Animer un atelier")];
    renderView();
    fireEvent.click(await screen.findByText("matchOpportunities.iCanHelp"));
    await waitFor(() => expect(rpcCalls).toContainEqual({ fn: "set_opportunity_feedback", args: { p_match_id: "a", p_verdict: "help" } }));
    fireEvent.click(screen.getByLabelText("matchOpportunities.hide : Animer un atelier"));
    await waitFor(() => expect(rpcCalls).toContainEqual({ fn: "set_opportunity_feedback", args: { p_match_id: "a", p_verdict: "not_relevant" } }));
  });

  it("sans rapprochement, propose d'élargir", async () => {
    confirmedCount = 1;
    const onWiden = vi.fn();
    renderView(onWiden);
    fireEvent.click(await screen.findByText("needsExplore.widenGuilds"));
    expect(onWiden).toHaveBeenCalledWith("me_and_guilds");
    expect(screen.getByText("needsExplore.forMe.empty")).toBeTruthy();
  });
});
