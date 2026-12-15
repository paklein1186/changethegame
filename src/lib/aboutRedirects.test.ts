import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ABOUT_DEFAULT_TAB,
  ABOUT_REDIRECTS,
  ABOUT_TAB_ALIASES,
  ABOUT_TAB_LABELS,
  ABOUT_TABS,
  aboutRedirectUrl,
  resolveAboutTab,
} from "./aboutRedirects";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";

function lookup(dict: unknown, key: string): unknown {
  return key.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], dict);
}

describe("onglets de /about", () => {
  it("garde les six onglets dans l'ordre décidé, En bref par défaut", () => {
    expect(ABOUT_TABS).toEqual(["brief", "how-it-works", "cooperative", "team", "manifesto", "roadmap"]);
    expect(ABOUT_DEFAULT_TAB).toBe("brief");
  });

  it("a un libellé traduit en français et en anglais pour chaque onglet", () => {
    for (const tab of ABOUT_TABS) {
      const key = ABOUT_TAB_LABELS[tab];
      expect(typeof lookup(fr, key), `fr ${key}`).toBe("string");
      expect(typeof lookup(en, key), `en ${key}`).toBe("string");
    }
    for (const key of ["aboutHub.title", "aboutHub.subtitle", "aboutHub.homeCoopCta"]) {
      expect(typeof lookup(fr, key), `fr ${key}`).toBe("string");
      expect(typeof lookup(en, key), `en ${key}`).toBe("string");
    }
  });

  it("résout un onglet, un ancien nom et un nom inconnu", () => {
    expect(resolveAboutTab("cooperative")).toBe("cooperative");
    expect(resolveAboutTab("purpose")).toBe("brief");
    expect(resolveAboutTab("what-comes-next")).toBe("roadmap");
    expect(resolveAboutTab("networks")).toBe("team");
    expect(resolveAboutTab("n-importe-quoi")).toBe("brief");
    expect(resolveAboutTab("")).toBe("brief");
    expect(resolveAboutTab(null)).toBe("brief");
    expect(resolveAboutTab(" manifesto ")).toBe("manifesto");
  });

  it("ne mène un ancien nom que vers un onglet qui existe", () => {
    for (const tab of Object.values(ABOUT_TAB_ALIASES)) expect(ABOUT_TABS).toContain(tab);
  });
});

describe("anciennes adresses de l'espace « À propos »", () => {
  const cases: [string, string][] = [
    ["/vision", "/about?tab=brief"],
    ["/vision?tab=purpose", "/about?tab=brief"],
    ["/vision?tab=manifesto", "/about?tab=manifesto"],
    ["/vision?tab=cooperative", "/about?tab=cooperative"],
    ["/vision?tab=what-comes-next", "/about?tab=roadmap"],
    ["/vision?tab=use-cases", "/about?tab=brief"],
    ["/vision?tab=features", "/about?tab=brief"],
    ["/vision?tab=inconnu", "/about?tab=brief"],
    ["/team", "/about?tab=team"],
    ["/team?tab=team", "/about?tab=team"],
    ["/team?tab=cooperative", "/about?tab=cooperative"],
    ["/team?tab=networks", "/about?tab=team"],
    ["/team?tab=inconnu", "/about?tab=team"],
    ["/purpose", "/about?tab=brief"],
    ["/platform", "/about?tab=brief"],
    ["/features", "/about?tab=brief"],
    ["/use-cases", "/about?tab=brief"],
    ["/how-it-works", "/about?tab=how-it-works"],
    ["/cooperative", "/about?tab=cooperative"],
    ["/cooperative-venture", "/about?tab=cooperative"],
    ["/governance", "/about?tab=cooperative"],
    ["/manifesto", "/about?tab=manifesto"],
    ["/roadmap", "/about?tab=roadmap"],
    ["/what-comes-next", "/about?tab=roadmap"],
    ["/support", "/guides"],
  ];

  it.each(cases)("%s → %s", (from, to) => {
    const url = new URL(from, "https://changethegame.xyz");
    expect(aboutRedirectUrl(url.pathname, url.search)).toBe(to);
  });

  it("couvre chaque adresse de la table", () => {
    const tested = new Set(cases.map(([from]) => from.split("?")[0]));
    for (const path of Object.keys(ABOUT_REDIRECTS)) expect(tested, path).toContain(path);
  });

  it("garde les autres paramètres et l'ancre", () => {
    expect(aboutRedirectUrl("/vision", "?tab=manifesto&utm_source=lettre&ref=abc")).toBe(
      "/about?tab=manifesto&utm_source=lettre&ref=abc",
    );
    expect(aboutRedirectUrl("/how-it-works", "?utm_source=lettre")).toBe("/about?tab=how-it-works&utm_source=lettre");
    expect(aboutRedirectUrl("/roadmap", "", "#ensuite")).toBe("/about?tab=roadmap#ensuite");
    expect(aboutRedirectUrl("/support", "?q=quete", "#quests")).toBe("/guides?q=quete#quests");
  });

  it("ignore l'onglet d'une page qui n'en avait pas", () => {
    expect(aboutRedirectUrl("/roadmap", "?tab=manifesto")).toBe("/about?tab=roadmap");
  });

  it("tolère une barre finale et laisse les autres pages tranquilles", () => {
    expect(aboutRedirectUrl("/team/", "")).toBe("/about?tab=team");
    expect(aboutRedirectUrl("/about", "")).toBeNull();
    expect(aboutRedirectUrl("/bugs", "")).toBeNull();
    expect(aboutRedirectUrl("/ecosystem", "?tab=governance")).toBeNull();
    expect(aboutRedirectUrl("/legal", "?tab=contact")).toBeNull();
  });

  it("est branchée dans App.tsx pour chaque ancienne adresse", () => {
    const app = readFileSync("src/App.tsx", "utf8");
    for (const path of Object.keys(ABOUT_REDIRECTS)) {
      expect(app, path).toContain(`<Route path="${path}" element={<AboutLegacyRedirect />} />`);
    }
    expect(app).toContain('<Route path="/about" element={<><AboutDocumentTitle /><AboutHub /></>} />');
    expect(app).toContain('<Route path="/bugs" element={<BugReportingPage />} />');
  });
});
