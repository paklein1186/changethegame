import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ViewAsBar } from "../ViewAsBar";
import { PreviewGuard, isAllowedInPreview } from "../PreviewGuard";
import { PUBLIC_PREVIEW_SCOPE, ViewAsProvider, useDataClient, useViewAs } from "../ViewAsContext";
import { useRecordQuestVisit } from "@/hooks/useRecordQuestVisit";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { previewModeFor, type PreviewMode } from "@/lib/viewAs";

const { appClient, anonClient, createClient, rpc } = vi.hoisted(() => {
  const rpc = vi.fn(async () => ({ error: null }));
  return {
    rpc,
    appClient: { name: "app", rpc },
    anonClient: { name: "anon" },
    createClient: vi.fn(() => ({ name: "anon" })),
  };
});

vi.mock("@/integrations/supabase/client", () => ({ supabase: appClient }));
vi.mock("@supabase/supabase-js", () => ({ createClient }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "admin-1", name: "Admin", email: "admin@example.org" } }) }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string) => k, i18n: { language: "fr" } }) }));

function Location() {
  const loc = useLocation();
  return <span data-testid="search">{loc.search}</span>;
}

/** La page : le sélecteur pour qui administre, le mode calculé comme sur les pages de guilde et de quête. */
function Page({ canAdminister, search }: { canAdminister: boolean; search: string }) {
  const mode = previewModeFor(new URLSearchParams(search).get("vue"), canAdminister);
  return (
    <>
      <ViewAsBar canAdminister={canAdminister} mode={mode} entity="guild" />
      <ViewAsProvider mode={mode}>
        <Mode />
      </ViewAsProvider>
      <Location />
    </>
  );
}
function Mode() {
  const { mode } = useViewAs();
  return <span data-testid="mode">{mode ?? "self"}</span>;
}

function renderAt(url: string, canAdminister: boolean) {
  const search = url.includes("?") ? url.slice(url.indexOf("?")) : "";
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Page canAdminister={canAdminister} search={search} />
    </MemoryRouter>,
  );
}

describe("sélecteur « Voir en tant que »", () => {
  it("n'existe pas pour qui n'administre pas l'entité", () => {
    renderAt("/guilds/g1", false);
    expect(screen.queryByText("viewAs.label")).toBeNull();
    expect(screen.queryByRole("button", { name: "viewAs.options.membre" })).toBeNull();
  });

  it("ignore un lien ?vue= ouvert par une autre personne", () => {
    renderAt("/guilds/g1?vue=membre", false);
    expect(screen.getByTestId("mode").textContent).toBe("self");
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("propose Admin · Membre · Public à l'admin, et la vue va dans l'adresse", async () => {
    renderAt("/guilds/g1?tab=work", true);
    expect(screen.getByRole("button", { name: "viewAs.options.admin" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "viewAs.options.membre" }));
    await waitFor(() => expect(screen.getByTestId("search").textContent).toBe("?tab=work&vue=membre"));
  });

  it("affiche le bandeau d'aperçu et « Revenir à ma vue »", async () => {
    renderAt("/guilds/g1?vue=membre", true);
    expect(screen.getByTestId("mode").textContent).toBe("membre");
    expect(screen.getByRole("status").textContent).toContain("viewAs.banner.membre");
    expect(screen.getByRole("status").textContent).toContain("viewAs.hint.membre.guild");
    fireEvent.click(screen.getByRole("button", { name: /viewAs.back/ }));
    await waitFor(() => expect(screen.getByTestId("search").textContent).toBe(""));
  });
});

describe("vue Public : client sans session", () => {
  const wrap = (mode: PreviewMode | null) => ({ children }: { children: ReactNode }) => <ViewAsProvider mode={mode}>{children}</ViewAsProvider>;

  it("le client des lectures est créé sans session ni jeton", () => {
    const { result } = renderHook(() => useDataClient(), { wrapper: wrap("public") });
    expect(result.current.client).toEqual(anonClient);
    expect(result.current.client).not.toBe(appClient);
    expect(createClient).toHaveBeenCalledTimes(1);
    const [, , options] = createClient.mock.calls[0] as unknown as [string, string, { auth: Record<string, unknown> }];
    expect(options.auth).toMatchObject({ persistSession: false, autoRefreshToken: false, detectSessionInUrl: false });
    expect(options.auth.storageKey).not.toMatch(/^sb-/);
    // Un cache à part : jamais mêlé aux lectures de la personne.
    expect(result.current.key(["guild", "g1"])).toEqual(["guild", "g1", PUBLIC_PREVIEW_SCOPE]);
  });

  it("ses composants voient un visiteur sans compte", () => {
    const { result } = renderHook(() => useCurrentUser(), { wrapper: wrap("public") });
    expect(result.current.id).toBe("");
  });

  it("hors aperçu et en vue Membre, le client et les clés de l'application", () => {
    for (const mode of [null, "membre"] as const) {
      const { result } = renderHook(() => ({ data: useDataClient(), user: useCurrentUser(), view: useViewAs() }), { wrapper: wrap(mode) });
      expect(result.current.data.client).toBe(appClient);
      expect(result.current.data.key(["guild", "g1"])).toEqual(["guild", "g1"]);
      expect(result.current.user.id).toBe("admin-1");
      expect(result.current.view.readOnly).toBe(mode !== null);
    }
  });
});

describe("aucune écriture en aperçu", () => {
  it("les boutons d'action ne répondent pas ; liens, onglets et accordéons restent utilisables", () => {
    const act = vi.fn();
    const tab = vi.fn();
    const expand = vi.fn();
    const submit = vi.fn((e: React.FormEvent) => e.preventDefault());
    render(
      <MemoryRouter>
        <PreviewGuard active>
          <button onClick={act}>Publier</button>
          <button aria-haspopup="menu" aria-expanded="false" onClick={act}>Menu</button>
          <div role="menuitem" onClick={act}>Supprimer</div>
          <button role="tab" onClick={tab}>Onglet</button>
          <button aria-expanded="false" onClick={expand}>Déplier</button>
          <button data-preview-allowed="" onClick={tab}>Voir tout</button>
          <form onSubmit={submit}><input aria-label="texte" /><button type="submit">Envoyer</button></form>
        </PreviewGuard>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByText("Publier"));
    fireEvent.pointerDown(screen.getByText("Menu"));
    fireEvent.click(screen.getByText("Menu"));
    fireEvent.click(screen.getByText("Supprimer"));
    fireEvent.keyDown(screen.getByText("Publier"), { key: "Enter" });
    fireEvent.click(screen.getByText("Envoyer"));
    fireEvent.submit(screen.getByText("Envoyer").closest("form")!);
    expect(act).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText("Onglet"));
    fireEvent.click(screen.getByText("Déplier"));
    fireEvent.click(screen.getByText("Voir tout"));
    expect(tab).toHaveBeenCalledTimes(2);
    expect(expand).toHaveBeenCalledTimes(1);
  });

  it("hors aperçu, rien n'est bloqué", () => {
    const act = vi.fn();
    render(<PreviewGuard active={false}><button onClick={act}>Publier</button></PreviewGuard>);
    fireEvent.click(screen.getByText("Publier"));
    expect(act).toHaveBeenCalledTimes(1);
  });

  it("reconnaît ce qui ne fait que regarder", () => {
    const a = document.createElement("a");
    a.href = "/quests/q1";
    const span = document.createElement("span");
    a.appendChild(span);
    expect(isAllowedInPreview(span)).toBe(true);
    expect(isAllowedInPreview(document.createElement("p"))).toBe(true);
    expect(isAllowedInPreview(document.createElement("button"))).toBe(false);
    expect(isAllowedInPreview(document.createElement("textarea"))).toBe(false);
  });
});

describe("aucune visite enregistrée en aperçu", () => {
  beforeEach(() => rpc.mockClear());

  const run = (mode: PreviewMode | null) => {
    const qc = new QueryClient();
    renderHook(() => useRecordQuestVisit("q1", "admin-1", true), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={qc}><ViewAsProvider mode={mode}>{children}</ViewAsProvider></QueryClientProvider>
      ),
    });
  };

  it("hors aperçu, la visite est notée", () => {
    run(null);
    expect(rpc).toHaveBeenCalledWith("record_quest_visit", { p_quest_id: "q1" });
  });

  it("en vue Membre comme en vue Public, rien n'est noté", () => {
    run("membre");
    run("public");
    expect(rpc).not.toHaveBeenCalled();
  });
});
