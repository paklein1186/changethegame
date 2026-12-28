import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import "@/i18n/config";
import i18n from "i18next";

const { rpc, state } = vi.hoisted(() => ({ rpc: vi.fn(), state: { view: {} as Record<string, unknown> } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
vi.mock("@/components/viewAs/ViewAsContext", () => ({ useDataClient: () => ({ client: { rpc }, key: (k: unknown[]) => k }) }));

import { QuestReturns } from "@/components/quest/QuestReturns";

const empty = { learnings: [] as unknown[], pending: [] as unknown[], sent: [] as unknown[], can_send: false, source_closed: false, tasks: [] as unknown[] };
const edit = {
  id: "r1", kind: "task_edit", worked: null as string | null, failed: null as string | null, title: "Terrain ou toit", description: null as string | null,
  created_at: "2026-12-28", from: { id: "q2", title: "Jardin en ville" }, current: { title: "Terrain", description: null as string | null, seen: "abc" },
};
const show = (canManage = true) => render(
  <QueryClientProvider client={new QueryClient()}><MemoryRouter><QuestReturns questId="q1" userId="u1" canManage={canManage} /></MemoryRouter></QueryClientProvider>);

describe("QuestReturns", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("fr");
    state.view = { ...empty };
    rpc.mockReset().mockImplementation(async (name: string) => ({ error: null, data: name === "quest_returns_view" ? state.view : null }));
  });

  it("accepte un texte avec l'empreinte de la version lue", async () => {
    state.view = { ...empty, pending: [edit] };
    show();
    expect(await screen.findByText("Terrain")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remplacer le texte" }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("decide_quest_return", { p_id: "r1", p_accept: true, p_seen: "abc" }));
  });

  it("une tâche supprimée ne peut qu'être refusée", async () => {
    state.view = { ...empty, pending: [{ ...edit, current: null }] };
    show();
    expect(await screen.findByRole("button", { name: "Refuser" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remplacer le texte" })).toBeNull();
  });

  it("envoie un nouveau texte depuis la reprise", async () => {
    state.view = { ...empty, can_send: true, source_closed: true, tasks: [{ id: "s1", title: "Terrain", description: "Au nord" }] };
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Partager un retour" }));
    expect(screen.queryByLabelText("Une tâche qui manque")).toBeNull();
    fireEvent.click(screen.getByLabelText("Un meilleur texte pour une tâche"));
    fireEvent.change(screen.getByLabelText("Quelle tâche ?"), { target: { value: "s1" } });
    expect(screen.getByRole("button", { name: "Envoyer" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Titre"), { target: { value: "Terrain ou toit" } });
    fireEvent.click(screen.getByRole("button", { name: "Envoyer" }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("send_quest_return", {
      p_reprise_id: "q1", p_kind: "task_edit", p_worked: null, p_failed: null, p_subtask_id: "s1", p_title: "Terrain ou toit", p_description: "Au nord",
    }));
  });

  it("un lecteur voit les apprentissages, sans aucune action", async () => {
    state.view = { ...empty, can_send: true, pending: [edit], learnings: [{ id: "l1", worked: "Le compost", failed: null, created_at: "2026-12-28", from: null }] };
    show(false);
    expect(await screen.findByText("1 apprentissage d'une reprise")).toBeInTheDocument();
    expect(screen.getByText("Une reprise de cette quête")).toBeInTheDocument();
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });
});
