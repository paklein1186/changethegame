import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  LEGAL_DEFAULT_TAB,
  LEGAL_REDIRECTS,
  LEGAL_RULES_SECTIONS,
  LEGAL_TAB_ALIASES,
  LEGAL_TAB_LABELS,
  LEGAL_TABS,
  PRIVACY_COOKIES_ANCHOR,
  legalRedirectUrl,
  resolveLegalTab,
} from "./legalRedirects";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";

function lookup(dict: unknown, key: string): unknown {
  return key.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], dict);
}

describe("onglets de /legal", () => {
  it("garde les cinq onglets dans l'ordre décidé, Mentions légales par défaut", () => {
    expect(LEGAL_TABS).toEqual(["mentions", "terms", "privacy", "cookies", "rules"]);
    expect(LEGAL_DEFAULT_TAB).toBe("mentions");
    expect(LEGAL_RULES_SECTIONS).toEqual(["community-guidelines", "ai-ethics", "security"]);
  });

  it("a un libellé traduit en français et en anglais pour chaque onglet", () => {
    for (const tab of LEGAL_TABS) {
      const key = LEGAL_TAB_LABELS[tab];
      expect(typeof lookup(fr, key), `fr ${key}`).toBe("string");
      expect(typeof lookup(en, key), `en ${key}`).toBe("string");
    }
  });

  it("résout un onglet, un ancien nom et un nom inconnu", () => {
    expect(resolveLegalTab("cookies")).toBe("cookies");
    expect(resolveLegalTab(" terms ")).toBe("terms");
    expect(resolveLegalTab("security")).toBe("rules");
    expect(resolveLegalTab("n-importe-quoi")).toBe("mentions");
    expect(resolveLegalTab("")).toBe("mentions");
    expect(resolveLegalTab(null)).toBe("mentions");
  });

  it("ne mène un ancien nom que vers un onglet qui existe", () => {
    for (const tab of Object.values(LEGAL_TAB_ALIASES)) expect(LEGAL_TABS).toContain(tab);
    for (const entry of Object.values(LEGAL_REDIRECTS)) expect(LEGAL_TABS).toContain(entry.tab);
  });
});

describe("anciennes adresses de l'espace « Légal »", () => {
  const cases: [string, string][] = [
    ["/terms", "/legal?tab=terms"],
    ["/privacy", "/legal?tab=privacy"],
    ["/cookies", "/legal?tab=cookies"],
    ["/community-guidelines", "/legal?tab=rules#community-guidelines"],
    ["/ai-ethics", "/legal?tab=rules#ai-ethics"],
    ["/security", "/legal?tab=rules#security"],
  ];

  it.each(cases)("%s → %s", (from, to) => {
    const url = new URL(from, "https://changethegame.xyz");
    expect(legalRedirectUrl(url.pathname, url.search, url.hash)).toBe(to);
  });

  it("couvre chaque adresse de la table", () => {
    const tested = new Set(cases.map(([from]) => from.split(/[?#]/)[0]));
    for (const path of Object.keys(LEGAL_REDIRECTS)) expect(tested, path).toContain(path);
  });

  it("garde les autres paramètres et l'ancre donnée", () => {
    expect(legalRedirectUrl("/privacy", "?utm_source=lettre&ref=abc")).toBe("/legal?tab=privacy&utm_source=lettre&ref=abc");
    expect(legalRedirectUrl("/terms", "?tab=privacy")).toBe("/legal?tab=terms");
    expect(legalRedirectUrl("/privacy", "", `#${PRIVACY_COOKIES_ANCHOR}`)).toBe(`/legal?tab=privacy#${PRIVACY_COOKIES_ANCHOR}`);
    expect(legalRedirectUrl("/security", "?utm_source=lettre", "#divulgation")).toBe("/legal?tab=rules&utm_source=lettre#divulgation");
    expect(legalRedirectUrl("/cookies", "", "gerer")).toBe("/legal?tab=cookies#gerer");
  });

  it("mène l'ancien onglet Contact à sa propre page, paramètres et ancre gardés", () => {
    expect(legalRedirectUrl("/legal", "?tab=contact")).toBe("/contact");
    expect(legalRedirectUrl("/legal", "?tab=contact&type=partnership", "#ecrire")).toBe("/contact?type=partnership#ecrire");
  });

  it("mène un nom de page empilée à sa section, et un nom inconnu aux mentions", () => {
    expect(legalRedirectUrl("/legal", "?tab=security")).toBe("/legal?tab=rules#security");
    expect(legalRedirectUrl("/legal", "?tab=ai-ethics&ref=x")).toBe("/legal?tab=rules&ref=x#ai-ethics");
    expect(legalRedirectUrl("/legal", "?tab=inconnu&ref=x")).toBe("/legal?tab=mentions&ref=x");
  });

  it("laisse tranquilles les adresses déjà bonnes et les autres pages", () => {
    expect(legalRedirectUrl("/legal", "")).toBeNull();
    for (const tab of LEGAL_TABS) expect(legalRedirectUrl("/legal", `?tab=${tab}`, "#x")).toBeNull();
    expect(legalRedirectUrl("/contact", "")).toBeNull();
    expect(legalRedirectUrl("/about", "?tab=team")).toBeNull();
    expect(legalRedirectUrl("/cookies/", "")).toBe("/legal?tab=cookies");
  });

  it("est branchée dans App.tsx pour chaque ancienne adresse, et le contact a sa page", () => {
    const app = readFileSync("src/App.tsx", "utf8");
    for (const path of Object.keys(LEGAL_REDIRECTS)) {
      expect(app, path).toContain(`<Route path="${path}" element={<LegalLegacyRedirect />} />`);
    }
    expect(app).toContain('<Route path="/legal" element={<LegalHub />} />');
    expect(app).toContain('<Route path="/contact" element={<ContactPage />} />');
    expect(app).not.toContain("/legal?tab=contact");
  });

  it("les liens du site visent les nouvelles adresses", () => {
    expect(readFileSync("src/components/SiteFooter.tsx", "utf8")).toContain('href: "/contact"');
    expect(readFileSync("src/components/CookieConsentBanner.tsx", "utf8")).not.toMatch(/to="\/cookies"/);
    const sitemap = readFileSync("public/sitemap.xml", "utf8");
    for (const tab of ["terms", "privacy", "cookies", "rules"]) expect(sitemap).toContain(`/legal?tab=${tab}<`);
    expect(sitemap).not.toMatch(/xyz\/(terms|privacy|cookies)</);
  });
});
