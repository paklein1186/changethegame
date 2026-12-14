import { describe, expect, it } from "vitest";
import {
  CURRENCIES_SECTIONS,
  ECONOMY_DEFAULT_TAB,
  ECONOMY_REDIRECTS,
  ECONOMY_TAB_ALIASES,
  ECONOMY_TAB_LABELS,
  ECONOMY_TABS,
  economyRedirectUrl,
  resolveEconomyTab,
} from "../economyRedirects";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";

function lookup(dict: unknown, key: string): unknown {
  return key.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], dict);
}

describe("onglets d'Économie", () => {
  it("garde trois onglets, Monnaies & valeur par défaut, sans Gouvernance", () => {
    expect(ECONOMY_TABS).toEqual(["currencies", "funding", "trust"]);
    expect(ECONOMY_DEFAULT_TAB).toBe("currencies");
    expect(ECONOMY_TABS).not.toContain("governance");
  });

  it("a un libellé et un titre en français et en anglais", () => {
    const keys = [...Object.values(ECONOMY_TAB_LABELS), "economyHub.title", "economyHub.subtitle", "economyHub.currenciesIntro"];
    for (const key of keys) {
      expect(typeof lookup(fr, key), `fr ${key}`).toBe("string");
      expect(typeof lookup(en, key), `en ${key}`).toBe("string");
    }
    expect(lookup(fr, "economyHub.title")).toBe("Économie");
    expect(lookup(en, "economyHub.title")).toBe("Economy");
  });

  it("affiche l'onglet par défaut pour un nom inconnu ou absent", () => {
    expect(resolveEconomyTab("trust")).toBe("trust");
    expect(resolveEconomyTab(null)).toBe("currencies");
    expect(resolveEconomyTab("inconnu")).toBe("currencies");
  });
});

describe("anciennes adresses d'Économie", () => {
  const cases: [string, string][] = [
    ["/ecosystem?tab=revenue", "/ecosystem?tab=currencies#revenue"],
    ["/ecosystem?tab=credits", "/ecosystem?tab=currencies#credits"],
    ["/ecosystem?tab=ovn", "/ecosystem?tab=currencies#ovn"],
    ["/ecosystem?tab=governance", "/about?tab=cooperative"],
    ["/ecosystem?tab=inconnu", "/ecosystem?tab=currencies"],
    ["/revenue-models", "/ecosystem?tab=currencies#revenue"],
    ["/credit-economy", "/ecosystem?tab=currencies#credits"],
  ];

  it.each(cases)("%s → %s", (from, to) => {
    const url = new URL(from, "https://changethegame.xyz");
    expect(economyRedirectUrl(url.pathname, url.search)).toBe(to);
  });

  it("couvre chaque ancien onglet et chaque ancienne page", () => {
    const tested = cases.map(([from]) => from).join(" ");
    for (const tab of Object.keys(ECONOMY_TAB_ALIASES)) expect(tested, tab).toContain(`tab=${tab}`);
    for (const path of Object.keys(ECONOMY_REDIRECTS)) expect(tested, path).toContain(path);
  });

  it("garde les autres paramètres, et l'ancre donnée l'emporte", () => {
    expect(economyRedirectUrl("/ecosystem", "?tab=credits&utm_source=lettre&ref=abc")).toBe(
      "/ecosystem?tab=currencies&utm_source=lettre&ref=abc#credits",
    );
    expect(economyRedirectUrl("/ecosystem", "?tab=governance&utm_source=lettre")).toBe(
      "/about?tab=cooperative&utm_source=lettre",
    );
    expect(economyRedirectUrl("/credit-economy/", "?utm_source=lettre", "#tresorerie")).toBe(
      "/ecosystem?tab=currencies&utm_source=lettre#tresorerie",
    );
    // Une ancienne page ouverte avec un ?tab= l'ignore : elle mène toujours à sa section.
    expect(economyRedirectUrl("/revenue-models", "?tab=trust")).toBe("/ecosystem?tab=currencies#revenue");
  });

  it("ne touche pas une adresse déjà bonne ni une autre page", () => {
    expect(economyRedirectUrl("/ecosystem", "")).toBeNull();
    expect(economyRedirectUrl("/ecosystem", "?tab=funding&utm_source=x")).toBeNull();
    expect(economyRedirectUrl("/ecosystem", "?tab=currencies", "#ovn")).toBeNull();
    expect(economyRedirectUrl("/about", "?tab=governance")).toBeNull();
  });

  it("vise des sections qui existent dans Monnaies & valeur", () => {
    for (const entry of Object.values(ECONOMY_TAB_ALIASES)) {
      if ("anchor" in entry && entry.anchor) expect(Object.values(CURRENCIES_SECTIONS)).toContain(entry.anchor);
    }
  });
});
