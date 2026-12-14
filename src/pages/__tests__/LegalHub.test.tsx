import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import LegalHub from "@/pages/LegalHub";
import { PRIVACY_COOKIES_ANCHOR } from "@/lib/legalRedirects";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string) => k, i18n: { language: "fr" } }) }));
vi.mock("@/components/PageShell", () => ({ PageShell: ({ children }: { children: ReactNode }) => children }));

function Where() {
  const { pathname, search, hash } = useLocation();
  return <p data-testid="where">{`${pathname}${search}${hash}`}</p>;
}

const at = (url: string) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/legal" element={<LegalHub />} />
        <Route path="/contact" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );

describe("hub « Légal »", () => {
  const scrolled: string[] = [];
  beforeEach(() => {
    scrolled.length = 0;
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this.id);
    };
  });
  afterEach(() => {
    document.title = "changethegame";
  });

  it("empile les trois pages de « Règles & IA », chacune sous son ancre, et va à l'ancre demandée", async () => {
    at("/legal?tab=rules#security");
    await screen.findByText("pages.security.title");
    for (const id of ["community-guidelines", "ai-ethics", "security"]) expect(document.getElementById(id)).not.toBeNull();
    await waitFor(() => expect(scrolled).toContain("security"));
    expect(document.title).toBe("legalHub.tabs.rules · legalHub.title · changethegame");
  });

  it("garde l'ancre des cookies dans la politique de confidentialité", async () => {
    at(`/legal?tab=privacy#${PRIVACY_COOKIES_ANCHOR}`);
    await screen.findByText("privacyPage.sections.cookies.title");
    expect(document.getElementById(PRIVACY_COOKIES_ANCHOR)).not.toBeNull();
    await waitFor(() => expect(scrolled).toContain(PRIVACY_COOKIES_ANCHOR));
    expect(screen.getAllByText("legalHub.tabs.cookies").some((el) => el.closest("a")?.getAttribute("href") === "/legal?tab=cookies")).toBe(true);
  });

  it("ouvre les mentions légales par défaut", async () => {
    at("/legal");
    expect(await screen.findByText("legalNotice.editorTitle")).toBeTruthy();
  });

  it("mène l'ancien onglet Contact à la page de contact, avec ses paramètres", async () => {
    at("/legal?tab=contact&type=partnership");
    expect((await screen.findByTestId("where")).textContent).toBe("/contact?type=partnership");
  });
});
