import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

// Les chiffres en direct (réseau de valeur, tableau de bord) ne comptent pas ici : toute requête rend une liste vide.
vi.mock("@/integrations/supabase/client", () => {
  const result = { data: [] as unknown[], count: 0, error: null as unknown };
  const builder: unknown = new Proxy(
    {},
    {
      get: (_target, prop) =>
        prop === "then"
          ? (ok: (v: typeof result) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(result).then(ok, ko)
          : () => builder,
    },
  );
  return { supabase: { from: () => builder } };
});
vi.mock("@/components/PageShell", () => ({ PageShell: ({ children }: { children: React.ReactNode }) => children }));

import i18n from "@/i18n/config";
import fr from "@/i18n/fr.json";
import CurrenciesTab from "../CurrenciesTab";
import EcosystemHub from "@/pages/EcosystemHub";

function show(node: React.ReactNode, at = "/ecosystem") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[at]}>{node}</MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("Économie › Monnaies & valeur", () => {
  const initial = i18n.language;
  beforeAll(() => i18n.changeLanguage("fr"));
  afterAll(() => i18n.changeLanguage(initial));

  it.each(["fr", "en"])("commence par le tableau, l'euro d'abord (%s)", async (lang) => {
    await i18n.changeLanguage(lang);
    show(<CurrenciesTab />);
    const rows = screen.getAllByRole("rowheader").map((c) => c.textContent);
    expect(rows).toEqual(["Euro", "Coins", lang === "fr" ? "Crédits" : "Credits", "$CTG", "XP"]);
    const table = screen.getByRole("table");
    const firstSection = document.getElementById("revenue")!;
    expect(table.compareDocumentPosition(firstSection) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it.each(["fr", "en"])("dit 1 % de décroissance, jamais 1,5 % (%s)", async (lang) => {
    await i18n.changeLanguage(lang);
    const { container } = show(<CurrenciesTab />);
    const text = container.textContent ?? "";
    expect(text).toMatch(/(^|[^\d,.])1 ?%/);
    expect(text).not.toMatch(/1[.,]5 ?%/);
    // Toute mention d'un taux mensuel parle de 1 %.
    for (const match of text.matchAll(/(\d+(?:[.,]\d+)?) ?% ?(?:par mois|\/ ?mois|per month|\/ ?month|monthly)/gi)) {
      expect(match[1], match[0]).toBe("1");
    }
  });

  it("n'explique la décroissance des crédits qu'une fois, et garde les ancres des anciens onglets", async () => {
    await i18n.changeLanguage("fr");
    const { container } = show(<CurrenciesTab />);
    const fadeTitles = screen.queryAllByText(/décroissance/i, { selector: "h2" });
    expect(fadeTitles).toHaveLength(1);
    // La seconde explication de la décroissance, les cinq couches et leur résumé ont quitté les textes :
    // le tableau des monnaies les remplace.
    expect((fr.revenuePage as Record<string, unknown>).demurrageP).toBeUndefined();
    expect((fr.creditEconomyPage as Record<string, unknown>).fourLayers).toBeUndefined();
    expect((fr.revenuePage as Record<string, unknown>).overviewP).toBeUndefined();
    for (const id of ["revenue", "credits", "ovn"]) expect(container.querySelector(`#${id}`), id).toBeTruthy();
    // L'OCU est expliqué dans « Financer une quête », plus ici.
    expect(screen.queryByText(/Unités Contributives Ouvertes/)).toBeNull();
  });
});

describe("Économie : anciens onglets", () => {
  function Where() {
    const { pathname, search, hash } = useLocation();
    return <p data-testid="where">{`${pathname}${search}${hash}`}</p>;
  }

  it("envoie la Gouvernance à À propos › Coopérative, avec les autres paramètres", async () => {
    show(
      <Routes>
        <Route path="/ecosystem" element={<EcosystemHub />} />
        <Route path="/about" element={<Where />} />
      </Routes>,
      "/ecosystem?tab=governance&utm_source=lettre",
    );
    expect((await screen.findByTestId("where")).textContent).toBe("/about?tab=cooperative&utm_source=lettre");
  });

  it("envoie un ancien onglet sur sa section de Monnaies & valeur", async () => {
    show(
      <Routes>
        <Route path="/ecosystem" element={<><EcosystemHub /><Where /></>} />
      </Routes>,
      "/ecosystem?tab=ovn",
    );
    expect((await screen.findByTestId("where")).textContent).toBe("/ecosystem?tab=currencies#ovn");
  });
});
