import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { QuestNeedsManager } from "../QuestNeedsManager";
import { ViewAsProvider } from "@/components/viewAs/ViewAsContext";
import type { PreviewMode } from "@/lib/viewAs";

// Besoins d'une quête sans compte (PA, 2026-12-15) : la base décide de ce qui est lisible, l'écran le montre en lecture
// seule et chaque « Je peux aider » lance l'inscription avec retour à l'endroit du besoin.
const { from, anonFrom, rows, user, access } = vi.hoisted(() => ({
  from: vi.fn(),
  anonFrom: vi.fn(),
  rows: { needs: [] as Record<string, unknown>[], role: null as string | null },
  user: { id: "" as string },
  access: { is_admin: false },
}));

function chain(result: () => unknown) {
  const c: Record<string, unknown> = {};
  for (const m of ["select", "eq", "order", "insert", "update", "delete"]) c[m] = vi.fn(() => c);
  c.maybeSingle = vi.fn(async () => result());
  c.then = (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) => Promise.resolve(result()).then(resolve, reject);
  return c;
}

vi.mock("@/integrations/supabase/client", () => ({ supabase: { from } }));
// Client sans session de l'aperçu public (« Voir en tant que »).
vi.mock("@/lib/anonSupabase", () => ({ getAnonSupabase: () => ({ from: anonFrom }) }));
vi.mock("@/hooks/useCurrentUser", () => ({ useCurrentUser: () => user }));
vi.mock("@/components/quest/questAccess", () => ({ useMyQuestAccess: () => ({ data: access }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/components/AIWriterButton", () => ({ AIWriterButton: (): null => null }));
vi.mock("@/i18n/config", () => ({ default: { t: (k: string) => k } }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string) => k, i18n: { language: "fr" } }) }));

function renderManager(props: Partial<React.ComponentProps<typeof QuestNeedsManager>> = {}, mode: PreviewMode | null = null) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <ViewAsProvider mode={mode}>
          <QuestNeedsManager questId="q1" questOwnerId="owner" {...props} />
        </ViewAsProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const need = (id: string, extra: Record<string, unknown> = {}) => ({
  id, quest_id: "q1", title: `Besoin ${id}`, description: `Détail ${id}`, category: "SKILLS", status: "OPEN", is_public: false, ...extra,
});

describe("QuestNeedsManager", () => {
  beforeEach(() => {
    from.mockReset();
    anonFrom.mockReset();
    user.id = "";
    access.is_admin = false;
    rows.role = null;
    rows.needs = [need("n1"), need("n2", { status: "MET" })];
    from.mockImplementation((table: string) =>
      table === "quest_needs"
        ? chain(() => ({ data: rows.needs, error: null }))
        : chain(() => ({ data: rows.role ? { role: rows.role } : null, error: null })),
    );
    anonFrom.mockImplementation(() => chain(() => ({ data: [need("p1")], error: null })));
  });

  it("sans compte, montre les besoins que la base renvoie, en lecture seule", async () => {
    renderManager({ readOnly: true });
    await waitFor(() => expect(screen.getByText("Besoin n1")).toBeTruthy());
    expect(screen.getByText("Détail n1")).toBeTruthy();
    expect(screen.getByText("Besoin n2")).toBeTruthy();
    // Lus avec les droits du visiteur : aucun filtre ajouté par l'écran, aucune autre table interrogée.
    expect(from).toHaveBeenCalledWith("quest_needs");
    expect(from).not.toHaveBeenCalledWith("quest_participants");
    expect(screen.queryByText("questActivity.addNeed")).toBeNull();
    expect(document.querySelector("#need-n1")).toBeTruthy();
  });

  it("sans compte, « Je peux aider » mène à l'inscription avec retour à l'endroit du besoin", async () => {
    renderManager({ readOnly: true });
    await waitFor(() => expect(screen.getByText("Besoin n1")).toBeTruthy());
    const links = screen.getAllByRole("link", { name: /questActivity.offerHelpGuest/ });
    // Un besoin satisfait n'appelle plus d'aide.
    expect(links).toHaveLength(1);
    const href = links[0].getAttribute("href") ?? "";
    expect(href.startsWith("/signup?")).toBe(true);
    expect(new URLSearchParams(href.split("?")[1]).get("redirect")).toBe("/quests/q1#need-n1");
  });

  it("sans compte, aucun bouton d'édition, même sans lecture seule ni créateur connu", async () => {
    access.is_admin = true; // une réponse inattendue ne doit rien ouvrir à un visiteur
    renderManager({ questOwnerId: "" });
    await waitFor(() => expect(screen.getByText("Besoin n1")).toBeTruthy());
    expect(screen.queryByText("questActivity.addNeed")).toBeNull();
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  it("connecté et responsable : les boutons d'édition, sans le lien d'inscription", async () => {
    user.id = "owner";
    renderManager();
    await waitFor(() => expect(screen.getByText("Besoin n1")).toBeTruthy());
    expect(screen.getByText("questActivity.addNeed")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /questActivity.offerHelpGuest/ })).toBeNull();
  });

  it("en aperçu « Membre », le responsable ne voit aucun bouton actif, seulement « Proposer mon aide » grisé", async () => {
    user.id = "owner";
    access.is_admin = true;
    renderManager({}, "membre");
    await waitFor(() => expect(screen.getByText("Besoin n1")).toBeTruthy());
    expect(screen.queryByText("questActivity.addNeed")).toBeNull();
    const buttons = screen.queryAllByRole("button");
    // Un seul : le besoin ouvert (le besoin satisfait n'appelle plus d'aide).
    expect(buttons).toHaveLength(1);
    expect(buttons[0].textContent).toContain("needsExplore.offerHelp");
    expect((buttons[0] as HTMLButtonElement).disabled).toBe(true);
  });

  it("connecté hors équipe : « Proposer mon aide » sur chaque besoin ouvert", async () => {
    user.id = "member";
    renderManager({ readOnly: true });
    await waitFor(() => expect(screen.getByText("Besoin n1")).toBeTruthy());
    const offers = screen.getAllByRole("button", { name: /needsExplore.offerHelp/ });
    expect(offers).toHaveLength(1);
    expect((offers[0] as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByText("questActivity.addNeed")).toBeNull();
  });

  it("connecté et responsable : pas de « Proposer mon aide » sur ses propres besoins", async () => {
    user.id = "owner";
    renderManager();
    await waitFor(() => expect(screen.getByText("Besoin n1")).toBeTruthy());
    expect(screen.queryByRole("button", { name: /needsExplore.offerHelp/ })).toBeNull();
  });

  it("en aperçu « Public », les besoins sont lus par le client sans session", async () => {
    renderManager({}, "public");
    await waitFor(() => expect(screen.getByText("Besoin p1")).toBeTruthy());
    expect(anonFrom).toHaveBeenCalledWith("quest_needs");
    expect(from).not.toHaveBeenCalledWith("quest_needs");
    expect(screen.queryByText("Besoin n1")).toBeNull();
  });
});
