import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

// Qui a déjà des dossiers les voit en premier, le mode d'emploi replié en dessous ; une première visite garde
// les étapes dépliées (PA, 2026-12-13).
let drafts: any[] = [];
let user: string | null = "u1";
function builder() {
  const b: any = {
    select: () => b, eq: () => b, order: () => b,
    then: (ok: any, ko: any) => Promise.resolve({ data: drafts, error: null }).then(ok, ko),
  };
  return b;
}
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => builder() } }));
vi.mock("@/components/PageShell", () => ({ PageShell: ({ children }: any) => <div>{children}</div> }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ session: user ? { user: { id: user } } : null }) }));
vi.mock("@/hooks/useDocumentTitle", () => ({ useDocumentTitle: () => {} }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string, o?: any): any => (o?.returnObjects ? [] : k), i18n: { language: "fr" } }),
}));

import IntegrateNetwork from "../IntegrateNetwork";

function show() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}><MemoryRouter><IntegrateNetwork /></MemoryRouter></QueryClientProvider>,
  );
}

describe("/integrer", () => {
  it("première visite : les étapes sont dépliées, sans liste de dossiers", async () => {
    drafts = []; user = "u1";
    const { container } = show();
    expect(await screen.findByText("integrateNetwork.steps.connect.title")).toBeTruthy();
    expect(container.querySelector("details")).toBeNull();
    expect(screen.queryByText("integrateNetwork.drafts.title")).toBeNull();
  });

  it("visiteur sans compte : les étapes sont dépliées", async () => {
    drafts = []; user = null;
    const { container } = show();
    expect(await screen.findByText("integrateNetwork.steps.account.title")).toBeTruthy();
    expect(container.querySelector("details")).toBeNull();
  });

  it("avec des dossiers : la liste d'abord, le mode d'emploi replié dessous", async () => {
    drafts = [{ id: "d1", payload: { organisation: { nom: "Réseau test" } }, updated_at: "2026-12-12T08:00:00Z", held_at: "2026-12-12T09:00:00Z" }];
    user = "u1";
    const { container } = show();
    const item = await screen.findByText("Réseau test");
    expect(screen.getByText("integrateNetwork.drafts.held")).toBeTruthy();
    const details = container.querySelector("details")!;
    expect(details).toBeTruthy();
    expect(details.open).toBe(false);
    expect(details.querySelector("summary")?.textContent).toBe("integrateNetwork.howto");
    expect(details.textContent).toContain("integrateNetwork.steps.connect.title");
    expect(item.compareDocumentPosition(details) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
