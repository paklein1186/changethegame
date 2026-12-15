import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const sb = vi.hoisted(() => ({ rpc: vi.fn(), invoke: vi.fn(), from: vi.fn() }));
const toasts = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: sb.rpc, from: sb.from, functions: { invoke: sb.invoke } },
}));
vi.mock("sonner", () => ({ toast: toasts }));

import i18n from "@/i18n/config";
import fr from "@/i18n/fr.json";
import AdminCoinWithdrawals from "../AdminCoinWithdrawals";

const base: Record<string, unknown> = {
  avatar_url: null, currency: "EUR", current_rate: 0.5, reviewed_at: null, reviewer_name: null, admin_note: null,
  processed_at: null, completed_at: null, refunded: false,
};
const ROWS = [
  { ...base, id: "w-pending", user_id: "u1", user_name: "Alix Exemple", amount_tokens: 40, amount_fiat: "20.00", status: "pending",
    created_at: "2026-12-15T09:00:00Z", reserved: true, connect_ready: true },
  { ...base, id: "w-legacy", user_id: "u2", user_name: "Camille Test", amount_tokens: 30, amount_fiat: 30, status: "pending",
    created_at: "2026-12-01T09:00:00Z", reserved: false, connect_ready: false },
  { ...base, id: "w-approved", user_id: "u3", user_name: "Dominique Essai", amount_tokens: 10, amount_fiat: 5, status: "approved",
    created_at: "2026-12-14T09:00:00Z", reserved: true, connect_ready: true },
  { ...base, id: "w-stuck", user_id: "u4", user_name: "Eden Démo", amount_tokens: 10, amount_fiat: 5, status: "processing",
    created_at: "2026-12-13T09:00:00Z", reserved: true, connect_ready: true },
  { ...base, id: "w-done", user_id: "u5", user_name: "Frédéric Passé", amount_tokens: 8, amount_fiat: 4, status: "completed",
    created_at: "2026-12-10T09:00:00Z", reserved: true, connect_ready: true, reviewer_name: "Admin Un", reviewed_at: "2026-12-10T10:00:00Z",
    completed_at: "2026-12-10T10:01:00Z" },
];

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <AdminCoinWithdrawals />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("Admin › Paiements › Retraits de Coins", () => {
  const initial = i18n.language;
  beforeAll(() => i18n.changeLanguage("fr"));
  afterAll(() => i18n.changeLanguage(initial));
  beforeEach(() => {
    sb.rpc.mockReset();
    sb.invoke.mockReset();
    sb.from.mockReset();
    toasts.success.mockReset();
    toasts.error.mockReset();
    sb.rpc.mockImplementation(async (name: string) => {
      if (name === "admin_coin_withdrawals") return { data: ROWS, error: null };
      if (name === "decide_coin_withdrawal") return { data: { id: "w-pending", status: "approved" }, error: null };
      return { data: null, error: { message: "inattendu" } };
    });
  });

  it("liste les demandes par admin_coin_withdrawals, ouvertes d'abord, avec lien profil, euros et compte Stripe", async () => {
    renderPage();
    const row = await screen.findByTestId("withdrawal-w-pending");
    expect(sb.rpc).toHaveBeenCalledWith("admin_coin_withdrawals", { p_limit: 200 });
    expect(sb.from).not.toHaveBeenCalled();
    expect(within(row).getByRole("link", { name: "Alix Exemple" })).toHaveAttribute("href", "/users/u1");
    expect(within(row).getByText(/20,00\s€/)).toBeInTheDocument();
    expect(within(row).getByText(fr.uiAdminCoinWithdrawals.connectReady)).toBeInTheDocument();
    // Ouvertes : la plus ancienne d'abord ; l'historique ensuite.
    const ids = screen.getAllByTestId(/^withdrawal-/).map((el) => el.dataset.testid);
    expect(ids).toEqual(["withdrawal-w-legacy", "withdrawal-w-stuck", "withdrawal-w-approved", "withdrawal-w-pending", "withdrawal-w-done"]);
    // Une ancienne demande ne s'approuve pas, un virement incertain n'a aucun bouton.
    const legacy = screen.getByTestId("withdrawal-w-legacy");
    expect(within(legacy).queryByRole("button", { name: fr.uiAdminCoinWithdrawals.approve })).toBeNull();
    expect(within(legacy).getByRole("button", { name: fr.uiAdminCoinWithdrawals.reject })).toBeInTheDocument();
    expect(within(screen.getByTestId("withdrawal-w-stuck")).queryByRole("button")).toBeNull();
    expect(within(screen.getByTestId("withdrawal-w-done")).getByText(/Admin Un/)).toBeInTheDocument();
  });

  it("approuver appelle decide_coin_withdrawal puis process-gameb-withdrawal avec le seul identifiant", async () => {
    sb.invoke.mockResolvedValue({ data: { success: true, transfer_id: "tr_x" }, error: null });
    renderPage();
    const row = await screen.findByTestId("withdrawal-w-pending");
    fireEvent.click(within(row).getByRole("button", { name: fr.uiAdminCoinWithdrawals.approve }));
    fireEvent.click(await screen.findByRole("button", { name: fr.uiAdminCoinWithdrawals.confirm.approveButton }));
    await waitFor(() => expect(sb.invoke).toHaveBeenCalledWith("process-gameb-withdrawal", { body: { withdrawal_id: "w-pending" } }));
    expect(sb.rpc).toHaveBeenCalledWith("decide_coin_withdrawal", { p_withdrawal_id: "w-pending", p_approve: true, p_note: null });
    await waitFor(() => expect(toasts.success).toHaveBeenCalledTimes(2));
    expect(toasts.error).not.toHaveBeenCalled();
  });

  it("montre l'erreur du versement quand le serveur refuse", async () => {
    const context = new Response(JSON.stringify({ error: "coin_withdrawal.payouts_disabled", status: "failed" }), { status: 409 });
    sb.invoke.mockResolvedValue({ data: null, error: { message: "Edge Function returned a non-2xx status code", context } });
    renderPage();
    const row = await screen.findByTestId("withdrawal-w-approved");
    fireEvent.click(within(row).getByRole("button", { name: fr.uiAdminCoinWithdrawals.payout }));
    fireEvent.click(await screen.findByRole("button", { name: fr.uiAdminCoinWithdrawals.confirm.payoutButton }));
    await waitFor(() => expect(toasts.error).toHaveBeenCalled());
    expect(toasts.error.mock.calls[0][0]).toContain(fr.uiAdminCoinWithdrawals.error.payouts_disabled);
    expect(sb.rpc).not.toHaveBeenCalledWith("decide_coin_withdrawal", expect.anything());
  });

  it("refuser transmet le motif et ne lance aucun virement ; un refus silencieux de la base s'affiche", async () => {
    sb.rpc.mockImplementation(async (name: string) => {
      if (name === "admin_coin_withdrawals") return { data: ROWS, error: null };
      return { data: null, error: null };
    });
    renderPage();
    const row = await screen.findByTestId("withdrawal-w-legacy");
    fireEvent.click(within(row).getByRole("button", { name: fr.uiAdminCoinWithdrawals.reject }));
    fireEvent.change(await screen.findByLabelText(fr.uiAdminCoinWithdrawals.noteLabel), { target: { value: "Montant inhabituel" } });
    fireEvent.click(screen.getByRole("button", { name: fr.uiAdminCoinWithdrawals.confirm.rejectButton }));
    await waitFor(() => expect(sb.rpc).toHaveBeenCalledWith("decide_coin_withdrawal", {
      p_withdrawal_id: "w-legacy", p_approve: false, p_note: "Montant inhabituel",
    }));
    await waitFor(() => expect(toasts.error).toHaveBeenCalled());
    expect(sb.invoke).not.toHaveBeenCalled();
  });

  it("sa propre demande : boutons grisés, avec l'explication", async () => {
    const mine = { ...ROWS[0], id: "w-mine", own_request: true };
    sb.rpc.mockImplementation(async (name: string) => (name === "admin_coin_withdrawals" ? { data: [mine], error: null } : { data: null, error: null }));
    renderPage();
    const row = await screen.findByTestId("withdrawal-w-mine");
    expect(within(row).getByRole("button", { name: fr.uiAdminCoinWithdrawals.approve })).toBeDisabled();
    expect(within(row).getByRole("button", { name: fr.uiAdminCoinWithdrawals.reject })).toBeDisabled();
    expect(within(row).getByText(fr.uiAdminCoinWithdrawals.ownRequest)).toBeInTheDocument();
  });

  it("virement incertain : un·e superadmin le marque versé avec une note obligatoire et l'identifiant facultatif", async () => {
    const stuck = { ...ROWS[3], can_mark: true };
    sb.rpc.mockImplementation(async (name: string) => {
      if (name === "admin_coin_withdrawals") return { data: [stuck], error: null };
      if (name === "mark_coin_withdrawal_paid") return { data: { id: "w-stuck", status: "completed" }, error: null };
      return { data: null, error: { message: "inattendu" } };
    });
    renderPage();
    const row = await screen.findByTestId("withdrawal-w-stuck");
    fireEvent.click(within(row).getByRole("button", { name: fr.uiAdminCoinWithdrawals.markPaid }));
    const confirm = await screen.findByRole("button", { name: fr.uiAdminCoinWithdrawals.confirm.mark_paidButton });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByLabelText(fr.uiAdminCoinWithdrawals.checkNoteLabel), { target: { value: "Virement trouvé dans Stripe, payé" } });
    fireEvent.change(screen.getByLabelText(fr.uiAdminCoinWithdrawals.transferLabel), { target: { value: "tr_123" } });
    expect(confirm).not.toBeDisabled();
    fireEvent.click(confirm);
    await waitFor(() => expect(sb.rpc).toHaveBeenCalledWith("mark_coin_withdrawal_paid", {
      p_withdrawal_id: "w-stuck", p_note: "Virement trouvé dans Stripe, payé", p_transfer_id: "tr_123",
    }));
    await waitFor(() => expect(toasts.success).toHaveBeenCalled());
    expect(sb.invoke).not.toHaveBeenCalled();
  });

  it("virement incertain : sans droit de le clore, aucun bouton", async () => {
    renderPage();
    const row = await screen.findByTestId("withdrawal-w-stuck");
    expect(within(row).queryByRole("button")).toBeNull();
    expect(within(row).getByText(fr.uiAdminCoinWithdrawals.superadminOnly)).toBeInTheDocument();
  });
});
