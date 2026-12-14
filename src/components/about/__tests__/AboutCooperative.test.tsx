/**
 * À propos › Coopérative (lot 5 de l'audit « À propos ») : un seul texte pour le futur sociétaire, lisible sans compte.
 * Entité et documents, les trois parts (SHARE_CLASSES), gouvernance, surplus en proposition soumise à l'AG,
 * sociétaires comptés sans nom, FAQ, et « Manifester mon intérêt » tant que l'achat est fermé.
 */
import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import i18next from "i18next";
import { I18nextProvider } from "react-i18next";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";

const rpc = vi.fn(async (name: string) =>
  name === "cooperative_shareholder_counts"
    ? { data: [{ share_class: "A", holders: 2 }, { share_class: "B", holders: 41 }, { share_class: "C", holders: 1 }], error: null }
    : { data: null, error: { message: "inconnue" } },
);
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (name: string) => rpc(name),
    from: () => ({ select: () => ({ eq: async () => ({ count: 37, error: null as { message: string } | null }) }) }),
  },
}));

import { AboutCooperative } from "../AboutCooperative";
import { SHARE_CLASSES } from "@/lib/colleges";
import { formatEuros } from "@/lib/shareClassFacts";
import { TREASURY_ALLOCATION, TREASURY_POOLS } from "@/lib/xpCreditsConfig";
import { COOPERATIVE_ISSUER } from "@/lib/cooperativeEntity";

async function show(lng: "fr" | "en" = "fr") {
  const i18n = i18next.createInstance();
  await i18n.init({ lng, resources: { fr: { translation: fr }, en: { translation: en } }, interpolation: { escapeValue: false } });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <I18nextProvider i18n={i18n}>
        <MemoryRouter><AboutCooperative /></MemoryRouter>
      </I18nextProvider>
    </QueryClientProvider>,
  );
}

const norm = (s: string) => s.replace(/\s/g, " ");
const section = (id: string) => document.getElementById(`cooperative-${id}`) as HTMLElement;

describe("AboutCooperative", () => {
  it("présente les sections dans l'ordre : entité, parts, gouvernance, surplus, sociétaires, FAQ, intérêt", async () => {
    await show();
    const ids = Array.from(document.querySelectorAll("section[id^='cooperative-']")).map((s) => s.id);
    expect(ids).toEqual([
      "cooperative-entity", "cooperative-shares", "cooperative-governance", "cooperative-surplus",
      "cooperative-shareholders", "cooperative-faq", "cooperative-interest",
    ]);
  });

  it("nomme l'émetteur et annonce les statuts à la constitution, sans numéro ni adresse", async () => {
    await show();
    const entity = section("entity");
    expect(entity.textContent).toContain(COOPERATIVE_ISSUER.name);
    expect(within(entity).getByRole("link", { name: new RegExp(COOPERATIVE_ISSUER.name) })).toHaveAttribute("href", COOPERATIVE_ISSUER.path);
    expect(entity.textContent).toContain("Statuts de la coopérative");
    expect(entity.textContent).toContain("Règlement d'ordre intérieur");
    expect(within(entity).getAllByText("Publié à la constitution de la coopérative.")).toHaveLength(2);
    expect(entity.textContent).not.toMatch(/BE ?0\d{3}|\b\d{4}\.\d{3}\.\d{3}\b|rue |avenue /i);
  });

  it("montre les trois parts avec les prix et voix de SHARE_CLASSES", async () => {
    await show();
    const text = norm(section("shares").textContent ?? "");
    for (const c of ["A", "B", "C"] as const) {
      expect(text).toContain(`${norm(formatEuros(SHARE_CLASSES[c].price, "fr"))} la part`);
      expect(text).toContain(`${SHARE_CLASSES[c].votes} voix par personne`);
    }
  });

  it("gouvernance : une voix par personne, les collèges comptés en base, le cercle restreint qui rembourse un refus", async () => {
    await show();
    const gov = section("governance");
    expect(gov.textContent).toContain(`B : ${SHARE_CLASSES.B.votes}, C : ${SHARE_CLASSES.C.votes}, A : ${SHARE_CLASSES.A.votes}`);
    expect(await within(gov).findByText(/37 maisons thématiques, donc 37 collèges/)).toBeInTheDocument();
    expect(gov.textContent).toContain("3 maisons au plus");
    expect(gov.textContent).toContain("Si l'agrément est refusé, la somme versée est remboursée.");
    expect(gov.textContent).toContain("Elle ne donne aucun droit de vote");
  });

  it("affiche le 40/30/20/10 de TREASURY_ALLOCATION avec « Proposition soumise à l'assemblée générale »", async () => {
    await show();
    const surplus = section("surplus");
    expect(within(surplus).getByText("Proposition soumise à l'assemblée générale")).toBeInTheDocument();
    for (const pool of TREASURY_POOLS) {
      expect(norm(within(surplus).getByTestId(`surplus-${pool}`).textContent ?? "")).toContain(`${TREASURY_ALLOCATION[pool].percent} %`);
    }
    expect(surplus.textContent).toContain("Aucun dividende n'est garanti");
  });

  it("compte les sociétaires par classe, sans aucun nom", async () => {
    await show();
    const box = section("shareholders");
    expect(await within(box).findByText("41 sociétaires")).toBeInTheDocument();
    expect(within(box).getByTestId("shareholders-A").textContent).toContain("2 sociétaires");
    expect(within(box).getByTestId("shareholders-C").textContent).toContain("1 sociétaire");
    expect(rpc).toHaveBeenCalledWith("cooperative_shareholder_counts");
    expect(within(box).queryByRole("link")).toBeNull();
    expect(box.querySelector("img")).toBeNull();
  });

  it("FAQ : risque, sortie, remboursement, dividende, agrément, monnaies", async () => {
    await show();
    const faq = section("faq");
    for (const q of ["Puis-je perdre ma mise ?", "Comment sortir ?", "À quel prix suis-je remboursé·e ?", "Y aura-t-il des dividendes ?", "Qui agrée ma part ?", "Une part, est-ce comme des $CTG, des crédits ou de l'XP ?"]) {
      expect(within(faq).getByRole("button", { name: q })).toBeInTheDocument();
    }
  });

  it("achat fermé : « Manifester mon intérêt » et un lien vers /shares", async () => {
    await show();
    const cta = section("interest");
    const interest = within(cta).getByRole("link", { name: /Manifester mon intérêt/ });
    expect(interest.getAttribute("href")).toMatch(/^mailto:/);
    expect(within(cta).getByRole("link", { name: /Voir le détail des parts/ })).toHaveAttribute("href", "/shares");
    expect(screen.getByText("La coopérative est en constitution")).toBeInTheDocument();
  });

  it("en anglais", async () => {
    await show("en");
    expect(screen.getByText("Proposal put to the general assembly")).toBeInTheDocument();
    expect(within(section("interest")).getByRole("link", { name: /Express my interest/ })).toBeInTheDocument();
  });
});
