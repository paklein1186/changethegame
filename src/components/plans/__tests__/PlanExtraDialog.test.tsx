import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: vi.fn(), rpc: vi.fn() } }));
vi.mock("@/hooks/usePlanLimits", () => ({ usePlanLimits: () => ({}) }));

import i18n from "@/i18n/config";
import fr from "@/i18n/fr.json";
import { PlanExtraDialog } from "../PlanExtraDialog";

const open = (props: Partial<Parameters<typeof PlanExtraDialog>[0]>) =>
  render(
    <MemoryRouter>
      <PlanExtraDialog kind="quest" open onOpenChange={() => {}} cost={10} balance={20} onConfirm={vi.fn()} {...props} />
    </MemoryRouter>,
  );

describe("Création au-delà du plan", () => {
  const initial = i18n.language;
  beforeAll(() => i18n.changeLanguage("fr"));
  afterAll(() => i18n.changeLanguage(initial));

  it("paie en crédits par la base, puis la création reprend", async () => {
    const onConfirm = vi.fn().mockResolvedValue({ ok: true, status: "bought" });
    open({ onConfirm });
    expect(screen.getByText(fr.planExtra.limit.quest)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Payer 10 crédits et continuer/ }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(1));
  });

  it("solde insuffisant : propose d'acheter des crédits ou de changer de plan, sans bouton de paiement", () => {
    open({ balance: 4 });
    expect(screen.getByText(fr.planExtra.notEnough)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Payer/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: new RegExp(fr.planExtra.buyCredits) })).toHaveAttribute("href", "/me/credits");
    expect(screen.getByRole("link", { name: new RegExp(fr.planExtra.seePlans) })).toHaveAttribute("href", "/plans");
  });

  it("refus de la base pour solde insuffisant : le dit", async () => {
    open({ onConfirm: vi.fn().mockResolvedValue({ ok: false, reason: "insufficient_credits" }) });
    fireEvent.click(screen.getByRole("button", { name: /Payer/ }));
    expect(await screen.findByText(fr.planExtra.notEnough)).toBeInTheDocument();
  });
});
