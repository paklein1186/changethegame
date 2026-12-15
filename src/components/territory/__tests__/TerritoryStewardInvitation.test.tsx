import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TerritoryStewardInvitation } from "../TerritoryStewardInvitation";

const { rpc, from, toast } = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn(), toast: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc, from } }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string, o?: Record<string, string>) => (o?.name ? `${k}:${o.name}` : k) }),
}));

/** Une requête PostgREST factice : chaque filtre est noté, la fin rend `result`. */
function query(result: unknown, filters: Array<[string, unknown]>) {
  const chain: Record<string, unknown> = {};
  for (const method of ["select", "order", "limit"]) chain[method] = () => chain;
  chain.eq = (column: string, value: unknown) => {
    filters.push([column, value]);
    return chain;
  };
  chain.maybeSingle = () => Promise.resolve({ data: result, error: null });
  return chain;
}

function renderBanner() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <TerritoryStewardInvitation territoryId="t1" territoryName="Joigny" userId="u6" />
    </QueryClientProvider>,
  );
}

describe("TerritoryStewardInvitation", () => {
  let filters: Array<[string, unknown]>;
  beforeEach(() => {
    rpc.mockReset();
    from.mockReset();
    toast.mockReset();
    filters = [];
  });

  it("montre l'invitation en attente de la personne et l'accepte par la base, sans rien écrire elle-même", async () => {
    from.mockImplementation((table: string) =>
      table === "stewardship_requests"
        ? query({ id: "inv-1", invited_by_user_id: "s1" }, filters)
        : query({ name: "Sam" }, []));
    rpc.mockResolvedValue({ data: "approved", error: null });
    renderBanner();

    await waitFor(() => expect(screen.getByText(/stewardInvitation.byPerson:Sam/)).toBeTruthy());
    expect(filters).toEqual(expect.arrayContaining([["requester_user_id", "u6"], ["kind", "invitation"], ["status", "pending"]]));
    fireEvent.click(screen.getByText("stewardInvitation.accept"));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("respond_territory_stewardship_invitation", { p_request_id: "inv-1", p_accept: true }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "stewardInvitation.toast.accepted" })));
    expect(from.mock.calls.map((c) => c[0])).not.toContain("trust_edges");
  });

  it("une invitation dont l'inviteur n'est plus steward ne vaut plus", async () => {
    from.mockImplementation((table: string) =>
      table === "stewardship_requests" ? query({ id: "inv-2", invited_by_user_id: null }, filters) : query(null, []));
    rpc.mockResolvedValue({ data: "withdrawn", error: null });
    renderBanner();
    await waitFor(() => expect(screen.getByText(/stewardInvitation.byUnknown/)).toBeTruthy());
    fireEvent.click(screen.getByText("stewardInvitation.accept"));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "stewardInvitation.toast.withdrawn" })));
  });

  it("ne montre rien sans invitation", async () => {
    from.mockImplementation(() => query(null, filters));
    const { container } = renderBanner();
    await waitFor(() => expect(from).toHaveBeenCalled());
    expect(container.textContent).toBe("");
  });
});
