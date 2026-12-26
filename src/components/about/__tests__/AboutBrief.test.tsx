import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

// Les chiffres en direct viennent de LandingStatBar (comptes publics), jamais d'un nombre écrit en dur.
const counts: Record<string, number> = { quests: 137, guilds: 166, territories: 159, profiles: 103 };
vi.mock("@/integrations/supabase/client", () => {
  const query = (table: string) => {
    const result = Promise.resolve({ count: counts[table], error: null as unknown });
    type Chain = PromiseLike<Awaited<typeof result>> & { eq: () => Chain };
    const chain: Chain = { eq: () => chain, then: (ok, ko) => result.then(ok, ko) };
    return chain;
  };
  return { supabase: { from: (table: string) => ({ select: () => query(table) }) } };
});
vi.mock("@/components/PageShell", () => ({ PageShell: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string) => k, i18n: { language: "fr" } }),
}));

import { AboutBrief } from "../AboutBrief";
import HowItWorksPage from "@/pages/HowItWorksPage";

function show(node: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter>{node}</MemoryRouter></QueryClientProvider>);
}

const hrefOf = (text: string) => screen.getByText(text).closest("a")?.getAttribute("href");

describe("AboutBrief", () => {
  it("dit ce qu'est changethegame avec le texte de la raison d'être", () => {
    show(<AboutBrief />);
    expect(screen.getByText("purposePage.vision")).toBeTruthy();
    expect(screen.getByText("purposePage.purpose")).toBeTruthy();
  });

  it("ouvre les cinq portes de la home, avec leurs vrais liens", () => {
    show(<AboutBrief />);
    expect(hrefOf("metaHome.doors.initiative.title")).toBe("/home/initiative");
    expect(hrefOf("metaHome.doors.territory.title")).toBe("/home/territoire");
    expect(hrefOf("metaHome.doors.contributor.title")).toBe("/competences");
    expect(hrefOf("metaHome.doors.organization.title")).toBe("/initiative?pour=organisation");
    expect(hrefOf("metaHome.doors.explorer.title")).toBe("/explore");
  });

  it("lie un cas d'usage à sa porte seulement quand elle existe", () => {
    show(<AboutBrief />);
    expect(hrefOf("useCases.cases.porteur_projet")).toBe("/initiative");
    expect(screen.getByText("useCases.cases.financeur").closest("a")).toBeNull();
  });

  it("montre Trois-Tiers, les chiffres lus en direct et qui porte la plateforme", async () => {
    show(<AboutBrief />);
    expect(hrefOf("aboutBrief.proofCta")).toBe("/guilds/4964c699-4684-43a9-b508-cee21c77e24e");
    expect(await screen.findByText((137).toLocaleString())).toBeTruthy();
    expect(screen.getByText("landing.stats.members")).toBeTruthy();
    expect(hrefOf("aboutBrief.carrierLinks.cooperative")).toBe("/about?tab=cooperative");
    expect(hrefOf("aboutBrief.carrierLinks.team")).toBe("/about?tab=team");
  });
});

describe("HowItWorksPage", () => {
  it("tient dans un onglet : six étapes, l'assistant et le tableau des monnaies, l'euro d'abord", () => {
    show(<HowItWorksPage embedded />);
    expect(screen.getAllByRole("listitem").length).toBeGreaterThanOrEqual(6);
    expect(hrefOf("howItWorksV2.assistant.cta")).toBe("/integrer");
    expect(hrefOf("howItWorksV2.pay.economyCta")).toBe("/ecosystem");
    const rows = screen.getAllByRole("rowheader").map((c) => c.textContent);
    expect(rows).toEqual([
      "howItWorksV2.pay.currencies.euro.name",
      "howItWorksV2.pay.currencies.coins.name",
      "howItWorksV2.pay.currencies.credits.name",
      "howItWorksV2.pay.currencies.ctg.name",
      "howItWorksV2.pay.currencies.xp.name",
    ]);
    expect(screen.queryByText("common.back")).toBeNull();
  });
});
