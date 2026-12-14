import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import i18next from "i18next";
import { I18nextProvider } from "react-i18next";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";
import { SHARE_CLASSES } from "@/lib/colleges";
import { formatEuros } from "@/lib/shareClassFacts";
import { ShareClassCards } from "../ShareClassCards";

// Une seule description des parts A, B et C pour la page Coopérative et /shares : prix lus dans SHARE_CLASSES.
async function show(lng: "fr" | "en", actions?: Parameters<typeof ShareClassCards>[0]["actions"]) {
  const i18n = i18next.createInstance();
  await i18n.init({ lng, resources: { fr: { translation: fr }, en: { translation: en } }, interpolation: { escapeValue: false } });
  render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter><ShareClassCards actions={actions} /></MemoryRouter>
    </I18nextProvider>,
  );
}

const norm = (s: string) => s.replace(/\s/g, " ");

describe("ShareClassCards", () => {
  it("montre les trois classes avec le prix de SHARE_CLASSES", async () => {
    await show("fr");
    expect(screen.getByText("Parts A — Fondateur·ices")).toBeInTheDocument();
    expect(screen.getByText("Parts B — Sociétaires")).toBeInTheDocument();
    expect(screen.getByText("Parts C — Partenaires stratégiques")).toBeInTheDocument();
    const text = norm(document.body.textContent ?? "");
    for (const c of ["A", "B", "C"] as const) {
      expect(text).toContain(`${norm(formatEuros(SHARE_CLASSES[c].price, "fr"))} la part`);
    }
    expect(text).not.toMatch(/Gardien|Intendant/);
  });

  it("garde les candidatures A et C et le lien vers /shares pour B par défaut", async () => {
    await show("en");
    expect(screen.getByText("Class A — Founders")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Become a member \(Class B\)/ })).toHaveAttribute("href", "/shares");
    expect(screen.getByRole("link", { name: /Apply for Class A/ }).getAttribute("href")).toMatch(/^mailto:/);
  });

  it("laisse une page remplacer le bouton d'une classe", async () => {
    await show("fr", { B: <button type="button">acheter</button> });
    expect(screen.getByRole("button", { name: "acheter" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Devenir sociétaire/ })).toBeNull();
  });
});
