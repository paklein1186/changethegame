import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";
import { TERMS_SECTIONS } from "@/pages/TermsPage";
import { PRIVACY_SECTIONS } from "@/pages/PrivacyPage";
import { LEGAL_PROCESSORS } from "@/lib/legalEntity";

type Dict = Record<string, unknown>;

/** Toutes les clés d'un arbre, les listes comptant leurs éléments (`body.0`, `body.1`…). */
function keysOf(node: unknown, prefix = ""): string[] {
  if (Array.isArray(node)) return node.flatMap((v, i) => keysOf(v, `${prefix}.${i}`));
  if (node && typeof node === "object") {
    return Object.entries(node as Dict).flatMap(([k, v]) => keysOf(v, prefix ? `${prefix}.${k}` : k));
  }
  return [prefix];
}

function lookup(dict: unknown, key: string): unknown {
  return key.split(".").reduce<unknown>((node, part) => (node as Dict | undefined)?.[part], dict);
}

const NAMESPACES = [
  "legalHub",
  "legalTexts",
  "legalNotice",
  "termsPage",
  "privacyPage",
  "pages.terms",
  "pages.privacy",
  "pages.cookies",
  "pages.community",
  "pages.aiEthics",
  "pages.security",
  "pages.contact",
  "uiCookiesPage",
  "uiSecurityPage",
  "uiAIEthicsPage",
  "uiCommunityGuidelinesPage",
  "pageTitles",
];

describe("textes légaux en français et en anglais", () => {
  it.each(NAMESPACES)("%s a les mêmes clés dans les deux langues", (ns) => {
    expect(keysOf(lookup(fr, ns)).sort()).toEqual(keysOf(lookup(en, ns)).sort());
    expect(keysOf(lookup(fr, ns)).length).toBeGreaterThan(0);
  });

  it("chaque section des conditions et de la confidentialité a un titre et des paragraphes", () => {
    for (const [ns, sections] of [["termsPage", TERMS_SECTIONS], ["privacyPage", PRIVACY_SECTIONS]] as const) {
      for (const s of sections) {
        for (const dict of [fr, en]) {
          expect(typeof lookup(dict, `${ns}.sections.${s.id}.title`), `${ns} ${s.id}`).toBe("string");
          const body = lookup(dict, `${ns}.sections.${s.id}.body`);
          expect(Array.isArray(body) && body.length > 0, `${ns} ${s.id}`).toBe(true);
        }
        for (const link of s.links ?? []) {
          expect(typeof lookup(fr, link.labelKey), link.labelKey).toBe("string");
          expect(typeof lookup(en, link.labelKey), link.labelKey).toBe("string");
        }
      }
      const used = new Set(sections.map((s) => s.id));
      expect(Object.keys(lookup(fr, `${ns}.sections`) as Dict).sort()).toEqual([...used].sort());
    }
  });

  it("chaque prestataire a son rôle traduit", () => {
    for (const p of LEGAL_PROCESSORS) {
      expect(typeof lookup(fr, `legalNotice.processors.${p.id}`), p.id).toBe("string");
      expect(typeof lookup(en, `legalNotice.processors.${p.id}`), p.id).toBe("string");
    }
  });

  it("date les conditions et la confidentialité", () => {
    for (const key of ["pages.terms.subtitle", "pages.privacy.subtitle"]) {
      expect(lookup(fr, key)).toMatch(/2026/);
      expect(lookup(en, key)).toMatch(/2026/);
    }
  });

  it("n'écrit aucune adresse dans le texte, et aucun « délégué à la protection des données »", () => {
    for (const dict of [fr, en]) {
      const text = JSON.stringify([lookup(dict, "termsPage"), lookup(dict, "privacyPage"), lookup(dict, "legalNotice")]);
      expect(text).not.toMatch(/@/);
      expect(text).not.toMatch(/délégué|data protection officer/i);
    }
  });
});

describe("adresses e-mail publiées", () => {
  // TeamHub.tsx appartient au lot 5 de l'audit (Coopérative), qui le réécrit : son pa@ part avec lui.
  const LEFT_TO_OTHER_LOTS = new Set([path.join("src", "pages", "TeamHub.tsx")]);

  function files(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) return files(full);
      return /\.(tsx?|json|html|txt|xml|md)$/.test(name) ? [full] : [];
    });
  }

  it("n'utilise ni legal@, ni security@, ni pa@ dans src/ et public/", () => {
    const offenders = [...files("src"), ...files("public")]
      .filter((f) => !LEFT_TO_OTHER_LOTS.has(f) && !f.endsWith("legalTexts.test.ts"))
      .filter((f) => /\b(legal|security|pa)@changethegame\.xyz/.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });
});
