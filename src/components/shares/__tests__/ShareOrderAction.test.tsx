import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import i18next from "i18next";
import { I18nextProvider } from "react-i18next";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";
import { ShareOrderAction } from "../ShareOrderAction";

// Part B sur /shares : achat fermé, la personne choisit un nombre et manifeste son intérêt ; achat ouvert, le paiement.
async function show(props: Partial<Parameters<typeof ShareOrderAction>[0]> = {}) {
  const i18n = i18next.createInstance();
  await i18n.init({ lng: "fr", resources: { fr: { translation: fr }, en: { translation: en } }, interpolation: { escapeValue: false } });
  const onPurchase = vi.fn();
  render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter>
        <ShareOrderAction shareClass="B" purchaseOpen={false} signedIn={false} onPurchase={onPurchase} {...props} />
      </MemoryRouter>
    </I18nextProvider>,
  );
  return { onPurchase };
}

const body = (a: HTMLElement) => new URLSearchParams((a.getAttribute("href") ?? "").split("?")[1]);

describe("ShareOrderAction", () => {
  it("achat fermé : « Manifester mon intérêt » porte la classe et le nombre choisis, sans bouton d'achat", async () => {
    await show();
    fireEvent.click(screen.getByRole("button", { name: "Une part de plus" }));
    fireEvent.click(screen.getByRole("button", { name: "Une part de plus" }));
    const link = screen.getByRole("link", { name: /Manifester mon intérêt/ });
    expect(link.getAttribute("href")).toMatch(/^mailto:/);
    expect(body(link).get("subject")).toBe("Intérêt pour des parts B");
    expect(body(link).get("body")).toContain("Nombre de parts : 3");
    expect(screen.queryByRole("button", { name: /Acheter|Confirmer/ })).toBeNull();
  });

  it("achat ouvert, connecté·e : le paiement avec le nombre choisi", async () => {
    const { onPurchase } = await show({ purchaseOpen: true, signedIn: true });
    fireEvent.click(screen.getByRole("button", { name: /Acheter des parts B/ }));
    fireEvent.click(screen.getByRole("button", { name: "Une part de plus" }));
    fireEvent.click(screen.getByRole("button", { name: /Confirmer l'achat/ }));
    expect(onPurchase).toHaveBeenCalledWith(2);
  });

  it("achat ouvert, visiteur : se connecter d'abord", async () => {
    await show({ purchaseOpen: true, signedIn: false });
    expect(screen.getByRole("link", { name: /Se connecter pour acheter/ }).getAttribute("href")).toBe("/login?redirect=%2Fshares");
  });
});
