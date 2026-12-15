import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const sb = vi.hoisted(() => ({ rpc: vi.fn() }));
const toasts = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: sb.rpc } }));
vi.mock("sonner", () => ({ toast: toasts }));

import i18n from "@/i18n/config";
import fr from "@/i18n/fr.json";
import { QuestEscrowRemainderCard } from "../QuestEscrowRemainderCard";

const STATE = {
  status: "pending", deadline: "2099-01-14T12:00:00Z", escrow_credits: 20, backed: 16, unbacked: 4, coins_escrow: 0, ctg_escrow: 0,
  can_decide: true, recipients: [{ user_id: "u4", name: "Quatre Exemple", avatar_url: null as string | null }, { user_id: "u5", name: "Cinq Test", avatar_url: null as string | null }],
};

function renderCard() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <QuestEscrowRemainderCard questId="q1" />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("Reste du séquestre sur la page de la quête", () => {
  const initial = i18n.language;
  beforeAll(() => i18n.changeLanguage("fr"));
  afterAll(() => i18n.changeLanguage(initial));
  beforeEach(() => {
    sb.rpc.mockReset();
    toasts.success.mockReset();
    toasts.error.mockReset();
    vi.stubGlobal("crypto", { ...globalThis.crypto, randomUUID: () => "req-1" });
  });

  it("ne montre rien quand il n'y a rien à décider", async () => {
    sb.rpc.mockResolvedValue({ data: { ...STATE, status: "returned" }, error: null });
    const { container } = renderCard();
    await waitFor(() => expect(sb.rpc).toHaveBeenCalledWith("quest_escrow_remainder", { p_quest_id: "q1" }));
    expect(container).toBeEmptyDOMElement();
  });

  it("distribue des crédits entiers ; ce qui n'est pas distribué est rendu par la base", async () => {
    sb.rpc.mockImplementation(async (name: string) => {
      if (name === "quest_escrow_remainder") return { data: STATE, error: null };
      if (name === "decide_quest_escrow_remainder") {
        return { data: { distributed: 10, recipients: 2, refunded_total: 6, refunded_count: 1, creator_refunded: 0, not_covered: 0, escrow_left: 4 }, error: null };
      }
      return { data: null, error: { message: "inattendu" } };
    });
    renderCard();
    expect(await screen.findByText(fr.questEscrow.remainder.title.replace("{{credits}}", "20"))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: fr.questEscrow.remainder.distribute }));
    const confirm = await screen.findByRole("button", { name: fr.questEscrow.remainder.distributeConfirm });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Crédits pour Quatre Exemple"), { target: { value: "2.5" } });
    expect(screen.getByText(fr.questEscrow.remainder.wholeCredits)).toBeInTheDocument();
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Crédits pour Quatre Exemple"), { target: { value: "6" } });
    fireEvent.change(screen.getByLabelText("Crédits pour Cinq Test"), { target: { value: "4" } });
    fireEvent.click(confirm);
    await waitFor(() => expect(sb.rpc).toHaveBeenCalledWith("decide_quest_escrow_remainder", {
      p_quest_id: "q1", p_choice: "distribute", p_recipients: [{ user_id: "u4", credits: 6 }, { user_id: "u5", credits: 4 }], p_request_id: "req-1",
    }));
    await waitFor(() => expect(toasts.success).toHaveBeenCalled());
  });

  it("rendre n'envoie aucun bénéficiaire ; un refus de la base s'affiche traduit", async () => {
    sb.rpc.mockImplementation(async (name: string) => {
      if (name === "quest_escrow_remainder") return { data: STATE, error: null };
      return { data: null, error: { message: "quest_escrow.remainder_decided" } };
    });
    renderCard();
    fireEvent.click(await screen.findByRole("button", { name: fr.questEscrow.remainder.return }));
    fireEvent.click(await screen.findByRole("button", { name: fr.questEscrow.remainder.returnConfirm }));
    await waitFor(() => expect(sb.rpc).toHaveBeenCalledWith("decide_quest_escrow_remainder", {
      p_quest_id: "q1", p_choice: "return", p_recipients: null, p_request_id: "req-1",
    }));
    await waitFor(() => expect(toasts.error).toHaveBeenCalledWith(fr.questEscrow.remainder.failed, { description: fr.questEscrow.errors.remainder_decided }));
  });

  it("sans droit de décider : lecture seule", async () => {
    sb.rpc.mockResolvedValue({ data: { ...STATE, can_decide: false, recipients: [] }, error: null });
    renderCard();
    expect(await screen.findByText(fr.questEscrow.remainder.readOnly)).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
