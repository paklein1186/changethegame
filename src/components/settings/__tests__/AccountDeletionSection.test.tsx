import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { AccountDeletionBlocker, AccountDeletionOutcome } from "@/lib/accountDeletion";

const signOut = vi.fn(async () => {});
const toast = vi.fn();
let blockers: AccountDeletionBlocker[] = [];
let outcome: AccountDeletionOutcome = { ok: true };
const requestAccountDeletion = vi.fn(async () => outcome);

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ signOut }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (k: string, o?: { name?: string }) => (o?.name ? `${k}:${o.name}` : k),
    i18n: { language: "fr" },
  }),
}));
vi.mock("@/lib/accountDeletion", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/accountDeletion")>();
  return {
    ...actual,
    fetchAccountDeletionBlockers: async () => blockers,
    requestAccountDeletion: () => requestAccountDeletion(),
  };
});

import { AccountDeletionSection } from "../AccountDeletionSection";

function show() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={["/me?tab=account"]}>
        <Routes>
          <Route path="/me" element={<AccountDeletionSection onExport={vi.fn()} />} />
          <Route path="/" element={<p>home page</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

async function openDialog() {
  fireEvent.click(screen.getByRole("button", { name: /accountDeletion.open/ }));
  await screen.findByText("accountDeletion.erasedTitle");
}

async function confirmDelete() {
  const next = screen.getByRole("button", { name: "accountDeletion.continue" });
  await waitFor(() => expect(next).toBeEnabled());
  fireEvent.click(next);
  fireEvent.change(screen.getByLabelText("accountDeletion.confirmPlaceholder"), { target: { value: "DELETE" } });
  fireEvent.click(screen.getByRole("button", { name: "accountDeletion.confirm" }));
}

describe("Réglages › Supprimer mon compte", () => {
  beforeEach(() => {
    blockers = [];
    outcome = { ok: true };
    signOut.mockClear();
    toast.mockClear();
    requestAccountDeletion.mockClear();
  });

  it("montre ce qui reste à régler avec un lien, et ne laisse pas supprimer", async () => {
    blockers = [
      { kind: "sole_guild_admin", entity_type: "guild", entity_id: "g1", label: "Les Jardins" },
      { kind: "shareholder", entity_type: null, entity_id: null, label: null },
    ];
    show();
    await openDialog();
    expect(await screen.findByText("accountDeletion.blockers.sole_guild_admin:Les Jardins")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /accountDeletion.blockerLink/ })).toHaveAttribute("href", "/guilds/g1/settings?tab=members");
    expect(screen.getByRole("link", { name: /accountDeletion.shareholderLink/ }).getAttribute("href")).toMatch(/^mailto:hello@changethegame\.xyz/);
    expect(screen.getByRole("button", { name: "accountDeletion.continue" })).toBeDisabled();
    expect(screen.getByRole("button", { name: /accountDeletion.exportButton/ })).toBeInTheDocument();
  });

  it("après la suppression, déconnecte et revient à l'accueil", async () => {
    show();
    await openDialog();
    await confirmDelete();
    await screen.findByText("home page");
    expect(requestAccountDeletion).toHaveBeenCalledTimes(1);
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "accountDeletion.doneTitle" }));
  });

  it("montre l'erreur, sans déconnecter", async () => {
    outcome = { ok: false, blockers: [], code: "auth_delete_failed", message: "boom" };
    show();
    await openDialog();
    await confirmDelete();
    expect(await screen.findByRole("alert")).toHaveTextContent("accountDeletion.authFailed");
    expect(signOut).not.toHaveBeenCalled();
  });

  it("un refus du serveur revient à la liste des blocages", async () => {
    outcome = { ok: false, blockers: [{ kind: "upcoming_booking", entity_type: "booking", entity_id: "b1", label: "Atelier" }], code: "blocked", message: null };
    show();
    await openDialog();
    await confirmDelete();
    expect(await screen.findByText("accountDeletion.blockers.upcoming_booking:Atelier")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("accountDeletion.refused");
    expect(screen.getByRole("button", { name: "accountDeletion.continue" })).toBeDisabled();
    expect(signOut).not.toHaveBeenCalled();
  });
});
