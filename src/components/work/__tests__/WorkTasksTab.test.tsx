import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

type Call = { table: string; op: string; payload?: unknown };
const calls: Call[] = [];
const state = { subtaskStatus: "BACKLOG", refuse: false };
const toast = vi.fn();

vi.mock("@/integrations/supabase/client", () => {
  const chain = (table: string, op: string) => {
    const c: Record<string, unknown> = {};
    for (const m of ["select", "eq", "order", "in", "contains", "limit"]) c[m] = () => c;
    const result = (): { data: unknown; error: unknown } => {
      if (op === "update") return { data: state.refuse ? [] : [{ id: "st1" }], error: null };
      if (op === "insert") return { data: { id: "log1" }, error: null };
      if (table === "quest_subtasks") {
        return { data: [{ id: "st1", title: "Invitation & Onboarding Flow", status: state.subtaskStatus, quest_id: "q1", assignee_user_ids: ["u1"], created_at: "2026-12-01", priority: "NONE", contribution_weight: 1 }], error: null };
      }
      if (table === "quests") return { data: [{ id: "q1", title: "Phygital", status: "ACTIVE", guild_id: "g1", guilds: { name: "G" } }], error: null };
      return { data: [], error: null };
    };
    c.maybeSingle = () => Promise.resolve(result()).then((r) => ({ ...r, data: Array.isArray(r.data) ? (r.data[0] ?? null) : r.data }));
    c.single = c.maybeSingle;
    c.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(result()).then(ok, ko);
    return c;
  };
  return {
    supabase: {
      from: (table: string) => ({
        select: () => chain(table, "select"),
        update: (payload: unknown) => {
          calls.push({ table, op: "update", payload });
          if (table === "quest_subtasks" && !state.refuse) state.subtaskStatus = (payload as { status: string }).status;
          return chain(table, "update");
        },
        insert: (payload: unknown) => { calls.push({ table, op: "insert", payload }); return chain(table, "insert"); },
        upsert: (payload: unknown) => { calls.push({ table, op: "upsert", payload }); return Promise.resolve({ data: null, error: null }); },
        delete: () => chain(table, "delete"),
      }),
      rpc: (...args: unknown[]) => { calls.push({ table: "rpc", op: String(args[0]) }); return Promise.resolve({ data: null, error: null }); },
    },
  };
});
vi.mock("@/hooks/useCurrentUser", () => ({ useCurrentUser: () => ({ id: "u1" }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));
vi.mock("@/hooks/useSupabaseData", () => ({ useTopics: () => ({ data: [] as unknown[] }), useTerritories: () => ({ data: [] as unknown[] }) }));
vi.mock("react-i18next", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  useTranslation: () => ({ t: (k: string) => k, i18n: { language: "fr" } }),
}));
vi.mock("@/components/home/ConfettiSpark", () => ({ ConfettiSpark: (): null => null }));

import { WorkTasksTab } from "@/components/work/WorkTasksTab";

function Where() {
  const loc = useLocation();
  return <p data-testid="where">{loc.pathname + loc.search}</p>;
}

const view = () => render(
  <QueryClientProvider client={new QueryClient()}>
    <MemoryRouter initialEntries={["/work?tab=tasks"]}>
      <Routes>
        <Route path="/work" element={<WorkTasksTab />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>
  </QueryClientProvider>,
);

describe("Mon espace › Tâches : cocher une sous-tâche", () => {
  beforeEach(() => {
    calls.length = 0;
    toast.mockClear();
    state.subtaskStatus = "BACKLOG";
    state.refuse = false;
  });

  it("l'écrit tout de suite, avec l'état de travail de la home et la contribution, sans rien émettre", async () => {
    view();
    fireEvent.click(await screen.findByRole("checkbox", { name: "Invitation & Onboarding Flow" }));
    await waitFor(() => expect(calls.some((c) => c.table === "contribution_logs" && c.op === "insert")).toBe(true));
    expect(calls).toContainEqual({ table: "quest_subtasks", op: "update", payload: { status: "DONE" } });
    expect(calls).toContainEqual({ table: "user_work_items", op: "upsert", payload: { user_id: "u1", entity_type: "quest_subtask", entity_id: "st1", work_state: "DONE" } });
    expect(calls.find((c) => c.table === "contribution_logs")?.payload).toMatchObject({ subtask_id: "st1", contribution_type: "TIME", guild_id: "g1" });
    // Seule lecture par fonction : la tâche est-elle une réponse payée en crédits (PA, 2026-12-29) ? Rien n'est émis.
    expect(calls.filter((c) => c.table === "rpc").map((c) => c.op)).toEqual(["subtask_paid_in_credits"]);
    expect(calls.some((c) => c.table === "quests")).toBe(false);
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "uiWorkTasksTab.taskDone" })));
  });

  it("dit que la base a refusé, et la tâche garde son statut", async () => {
    state.refuse = true;
    view();
    fireEvent.click(await screen.findByRole("checkbox", { name: "Invitation & Onboarding Flow" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "uiWorkTasksTab.statusRefused", variant: "destructive" })));
    expect(calls.some((c) => c.table === "contribution_logs" || c.table === "user_work_items")).toBe(false);
    expect(await screen.findByRole("checkbox", { name: "Invitation & Onboarding Flow" })).not.toBeChecked();
  });

  it("une quête cochée mène à sa clôture au lieu d'être terminée d'ici", async () => {
    state.subtaskStatus = "DONE"; // sa seule sous-tâche est faite : la quête elle-même est listée
    view();
    fireEvent.click(await screen.findByRole("checkbox", { name: "Phygital" }));
    expect(await screen.findByTestId("where")).toHaveTextContent("/quests/q1?cloturer=1");
    expect(calls.filter((c) => c.op === "update" || c.table === "rpc")).toEqual([]);
  });
});
