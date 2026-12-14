import { describe, expect, it } from "vitest";
import { CONTACT_EMAIL, contactMailto } from "@/lib/contactMail";

describe("contact : un e-mail préparé, jamais un faux envoi", () => {
  it("adresse le message à l'adresse affichée, sujet et texte encodés", () => {
    const href = contactMailto("changethegame — Partenariat", "Bonjour & merci\nà demain");
    expect(href.startsWith(`mailto:${CONTACT_EMAIL}?`)).toBe(true);
    expect(href).toContain("subject=changethegame%20%E2%80%94%20Partenariat");
    expect(href).toContain("body=Bonjour%20%26%20merci%0A%C3%A0%20demain");
  });

  it("n'ajoute pas de corps vide", () => {
    expect(contactMailto("Sujet", "   ")).toBe(`mailto:${CONTACT_EMAIL}?subject=Sujet`);
  });
});
