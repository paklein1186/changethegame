import { describe, expect, it } from "vitest";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";
import { HOME_DOORS } from "../homeDoors";
import { ABOUT_CARRIER_LINKS, ABOUT_OFFERINGS, CURRENCIES, ECONOMY_PATH, HOW_IT_WORKS_STEPS } from "../aboutContent";
import { USE_CASES } from "../useCases";
import { startForPosture } from "../onboardingIntent";

type Tree = Record<string, unknown>;
const LANGS = { fr: fr as Tree, en: en as Tree };

function get(tree: Tree, key: string): unknown {
  return key.split(".").reduce<unknown>((node, part) => (node && typeof node === "object" ? (node as Tree)[part] : undefined), tree);
}

function leaves(node: unknown, prefix = ""): string[] {
  if (!node || typeof node !== "object") return [prefix];
  return Object.entries(node as Tree).flatMap(([k, v]) => leaves(v, prefix ? `${prefix}.${k}` : k));
}

function expectText(key: string) {
  for (const [lang, tree] of Object.entries(LANGS)) {
    const value = get(tree, key);
    expect(typeof value === "string" && value.trim().length > 0, `${lang}: ${key}`).toBe(true);
  }
}

describe("les cinq portes de la home", () => {
  it("ouvre les cinq postures, une fois chacune, dans l'ordre de l'écran", () => {
    expect(HOME_DOORS.map((d) => d.posture)).toEqual(["initiative", "territory", "contributor", "organization", "explorer"]);
    expect(HOME_DOORS.filter((d) => d.primary).map((d) => d.key)).toEqual(["initiative", "territory"]);
  });

  it("mène aux vraies pages, que l'inscription reprend ensuite", () => {
    expect(Object.fromEntries(HOME_DOORS.map((d) => [d.key, d.to]))).toEqual({
      initiative: "/home/initiative",
      territory: "/home/territoire",
      contributor: "/competences",
      organization: "/initiative?pour=organisation",
      explorer: "/explore",
    });
    for (const d of HOME_DOORS) expect(startForPosture(d.posture, null, null)).not.toBeNull();
  });

  it("a un titre et une description dans les deux langues", () => {
    for (const d of HOME_DOORS) {
      expectText(`metaHome.doors.${d.key}.title`);
      expectText(`metaHome.doors.${d.key}.desc`);
    }
  });
});

describe("À propos › En bref", () => {
  it("reprend le texte de référence de la raison d'être", () => {
    expectText("purposePage.vision");
    expectText("purposePage.purpose");
    expectText("metaHome.storyShort");
  });

  it("montre les six choses qu'on trouve aujourd'hui, chacune avec son lien", () => {
    expect(ABOUT_OFFERINGS.map((o) => o.key)).toEqual(["guilds", "quests", "services", "methodologies", "territories", "assistant"]);
    for (const o of ABOUT_OFFERINGS) {
      expect(o.to.startsWith("/")).toBe(true);
      expectText(`aboutBrief.offerings.${o.key}.title`);
      expectText(`aboutBrief.offerings.${o.key}.desc`);
    }
    expect(ABOUT_OFFERINGS.find((o) => o.key === "assistant")?.to).toBe("/integrer");
  });

  it("nomme chaque cas d'usage reconnu", () => {
    for (const c of USE_CASES) expectText(`useCases.cases.${c.code}`);
  });

  it("renvoie la coopérative et l'équipe vers les onglets du hub", () => {
    expect(ABOUT_CARRIER_LINKS.map((l) => l.to)).toEqual(["/about?tab=cooperative", "/about?tab=team"]);
    for (const l of ABOUT_CARRIER_LINKS) expectText(`aboutBrief.carrierLinks.${l.key}`);
  });
});

describe("Comment ça marche", () => {
  it("tient en cinq ou six étapes, chacune avec un titre et un texte", () => {
    expect(HOW_IT_WORKS_STEPS.length).toBeGreaterThanOrEqual(5);
    expect(HOW_IT_WORKS_STEPS.length).toBeLessThanOrEqual(6);
    for (const s of HOW_IT_WORKS_STEPS) {
      expectText(`howItWorksV2.steps.${s}.title`);
      expectText(`howItWorksV2.steps.${s}.text`);
    }
  });

  it("commence le tableau des monnaies par l'euro, puis les monnaies internes", () => {
    expect(CURRENCIES[0]).toBe("euro");
    expect(CURRENCIES).toEqual(["euro", "coins", "credits", "ctg", "xp"]);
    for (const c of CURRENCIES) {
      expectText(`howItWorksV2.pay.currencies.${c}.name`);
      expectText(`howItWorksV2.pay.currencies.${c}.use`);
      expectText(`howItWorksV2.pay.currencies.${c}.note`);
    }
    expect(ECONOMY_PATH).toBe("/ecosystem");
  });

  it("dit que l'XP ne donne aucun droit de vote", () => {
    expect(get(LANGS.fr, "howItWorksV2.pay.currencies.xp.note")).toMatch(/aucun droit de vote/);
    expect(get(LANGS.en, "howItWorksV2.pay.currencies.xp.note")).toMatch(/no voting right/);
  });
});

describe("les textes des deux onglets", () => {
  const namespaces = ["aboutBrief", "howItWorksV2"];

  it("ont les mêmes clés en français et en anglais", () => {
    for (const ns of namespaces) expect(leaves(get(LANGS.en, ns)).sort()).toEqual(leaves(get(LANGS.fr, ns)).sort());
  });

  it("ne parlent plus de ce qui n'existe plus", () => {
    const text = namespaces
      .flatMap((ns) => Object.values(LANGS).map((tree) => JSON.stringify(get(tree, ns))))
      .join(" ");
    expect(text).not.toMatch(/persona|pods?\b|intendants|stewards council|opérateurs|operators|financeurs|funders/i);
  });
});
