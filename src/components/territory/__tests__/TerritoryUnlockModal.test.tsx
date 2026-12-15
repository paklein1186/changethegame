import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TerritoryUnlockModal } from "../TerritoryUnlockModal";

const { rpc, from, toast } = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn(), toast: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc, from } }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string, o?: { returnObjects?: boolean }) => (o?.returnObjects ? [`${k}.0`] : k) }),
}));

function renderModal() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <TerritoryUnlockModal open onClose={() => {}} territory={{ id: "t1", name: "Joigny", level: "TOWN" }} currentUserXpLevel={2} currentUserId="u1" />
    </QueryClientProvider>,
  );
}

describe("TerritoryUnlockModal", () => {
  it("envoie une demande de stewardship et ne crée plus de lien", async () => {
    rpc.mockResolvedValue({ data: "req-1", error: null });
    const tables: string[] = [];
    from.mockImplementation((table: string) => {
      tables.push(table);
      return { update: () => ({ eq: () => Promise.resolve({ data: null, error: null }) }) };
    });
    renderModal();

    fireEvent.click(screen.getByText("unlockModal.step1.continue"));
    fireEvent.change(screen.getByLabelText(/unlockModal.step2.descriptionLabel/), { target: { value: "J'habite ici" } });
    fireEvent.click(screen.getByText("unlockModal.step2.continue"));
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByText("unlockModal.step3.pioneerThisTerritory"));

    await waitFor(() => expect(screen.getByText("unlockModal.step4.sent")).toBeTruthy());
    expect(rpc).toHaveBeenCalledWith("request_territory_stewardship", { p_territory_id: "t1", p_motivation: "J'habite ici" });
    expect(tables).not.toContain("trust_edges");
    expect(tables).not.toContain("xp_events");
    expect(tables).not.toContain("territories");
  });

  it("reste à l'étape du serment quand la base refuse", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "already_steward" } });
    from.mockReset();
    renderModal();
    fireEvent.click(screen.getByText("unlockModal.step1.continue"));
    fireEvent.click(screen.getByText("unlockModal.step2.continue"));
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByText("unlockModal.step3.pioneerThisTerritory"));

    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ description: "unlockModal.toast.alreadySteward" })));
    expect(screen.queryByText("unlockModal.step4.sent")).toBeNull();
    expect(from).not.toHaveBeenCalled();
  });
});
