import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import LegalNoticePage from "@/pages/LegalNoticePage";
import { LEGAL_ENTITY, LEGAL_PROCESSORS, PRIVACY_EMAIL, editorRows, type LegalEntity } from "@/lib/legalEntity";
import { CONTACT_EMAIL } from "@/lib/contactMail";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string) => k, i18n: { language: "fr" } }) }));
vi.mock("@/components/PageShell", () => ({ PageShell: ({ children }: { children: ReactNode }) => children }));

const page = (entity?: LegalEntity) => render(<MemoryRouter><LegalNoticePage embedded entity={entity} /></MemoryRouter>);

describe("source des mentions légales", () => {
  it("nomme Poiethic et n'invente aucun autre champ", () => {
    expect(LEGAL_ENTITY.name).toBe("Poiethic");
    expect(LEGAL_ENTITY.legalForm).toBeNull();
    expect(LEGAL_ENTITY.companyNumber).toBeNull();
    expect(LEGAL_ENTITY.registeredOffice).toBeNull();
    expect(LEGAL_ENTITY.publicationDirector).toBeNull();
    expect(LEGAL_ENTITY.contactEmail).toBe(CONTACT_EMAIL);
    expect(LEGAL_ENTITY.privacyEmail).toBe(PRIVACY_EMAIL);
    expect(PRIVACY_EMAIL).toBe("privacy@changethegame.xyz");
  });

  it("ne garde que les champs remplis, dans l'ordre", () => {
    expect(editorRows().map((r) => r.field)).toEqual(["name"]);
    const filled = editorRows({ ...LEGAL_ENTITY, companyNumber: "BE 0000.000.000", legalForm: "   ", registeredOffice: "" });
    expect(filled.map((r) => [r.field, r.value])).toEqual([["name", "Poiethic"], ["companyNumber", "BE 0000.000.000"]]);
  });
});

describe("page des mentions légales", () => {
  it("n'affiche pas un champ vide, ni texte d'attente", () => {
    page();
    const editor = screen.getByTestId("legal-editor");
    expect(within(editor).getByText("legalNotice.fields.name")).toBeTruthy();
    expect(within(editor).getByText("Poiethic")).toBeTruthy();
    for (const field of ["legalForm", "companyNumber", "registeredOffice", "publicationDirector"]) {
      expect(within(editor).queryByText(`legalNotice.fields.${field}`)).toBeNull();
    }
    expect(document.body.textContent).not.toMatch(/compléter|complete|TODO|null/i);
  });

  it("affiche un champ dès qu'il est rempli", () => {
    page({ ...LEGAL_ENTITY, registeredOffice: "Rue de l'Exemple 1, 1000 Ville", publicationDirector: "Direction de test" });
    const editor = screen.getByTestId("legal-editor");
    expect(within(editor).getByText("legalNotice.fields.registeredOffice")).toBeTruthy();
    expect(within(editor).getByText("Rue de l'Exemple 1, 1000 Ville")).toBeTruthy();
    expect(within(editor).getByText("Direction de test")).toBeTruthy();
    expect(within(editor).queryByText("legalNotice.fields.companyNumber")).toBeNull();
  });

  it("donne les deux adresses, la coopérative et chaque prestataire", () => {
    page();
    expect(screen.getByText(CONTACT_EMAIL).closest("a")?.getAttribute("href")).toBe(`mailto:${CONTACT_EMAIL}`);
    expect(screen.getByText(PRIVACY_EMAIL).closest("a")?.getAttribute("href")).toBe(`mailto:${PRIVACY_EMAIL}`);
    expect(screen.getByText("legalNotice.cooperativeLink").closest("a")?.getAttribute("href")).toBe("/about?tab=cooperative");
    for (const p of LEGAL_PROCESSORS) expect(screen.getByText(p.name)).toBeTruthy();
  });
});
