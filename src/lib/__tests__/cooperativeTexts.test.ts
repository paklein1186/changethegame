/**
 * Textes de la coopérative (lot 5 de l'audit « À propos », décisions PA du 2026-12-15) :
 * - la répartition 40/30/20/10 et tout dividende sont une proposition soumise à l'assemblée générale, jamais acquis ;
 * - ces chiffres ne viennent que de TREASURY_ALLOCATION, et chaque écran qui les montre porte la mention ;
 * - les textes de l'onglet Coopérative existent en français et en anglais, avec les mêmes clés.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";
import { TREASURY_ALLOCATION, TREASURY_POOLS } from "@/lib/xpCreditsConfig";

type Dict = Record<string, unknown>;
const LANGS = { fr: fr as Dict, en: en as Dict };

function flat(value: unknown, prefix = ""): Record<string, string> {
  if (typeof value === "string") return { [prefix]: value };
  if (Array.isArray(value)) return Object.assign({}, ...value.map((v, i) => flat(v, `${prefix}[${i}]`)));
  if (value && typeof value === "object") {
    return Object.assign({}, ...Object.entries(value).map(([k, v]) => flat(v, prefix ? `${prefix}.${k}` : k)));
  }
  return {};
}

const NAMESPACES = ["aboutCooperative", "cooperativeGovernance", "cooperativeSurplus", "shareInterest", "shareholderCounts"];

describe("clés de l'onglet Coopérative", () => {
  it("le français et l'anglais ont les mêmes clés", () => {
    for (const ns of NAMESPACES) {
      expect(Object.keys(flat(LANGS.en[ns])).sort(), ns).toEqual(Object.keys(flat(LANGS.fr[ns])).sort());
      expect(Object.keys(flat(LANGS.fr[ns])).length, ns).toBeGreaterThan(0);
    }
  });

  it("les anciennes pages fusionnées n'ont plus de textes", () => {
    for (const lang of Object.values(LANGS)) {
      expect(lang.cooperativeVenturePage).toBeUndefined();
      expect(lang.uiCooperativeVenturePage).toBeUndefined();
      expect((lang.teamHub as Dict).cooperative).toBeUndefined();
      expect((lang.governancePage as Dict).assemblyP).toBeUndefined();
    }
  });
});

describe("dividendes et surplus : une proposition, pas un engagement", () => {
  const CAUTIOUS = /éventuel|possible|proposition soumise|proposal put to|sans dividende|no dividend|aucun dividende|n'ouvre droit à aucun|carry no dividend|rien n'est promis|nothing is promised/i;

  it("aucun texte ne présente un dividende comme acquis", () => {
    for (const [lng, lang] of Object.entries(LANGS)) {
      for (const [key, text] of Object.entries(flat(lang))) {
        if (!/dividend/i.test(text)) continue;
        if (/\?\s*$/.test(text) || key === "aboutCooperative.surplus.title") continue; // une question ou un titre
        expect(text, `${lng} ${key}`).toMatch(CAUTIOUS);
        expect(text, `${lng} ${key}`).not.toMatch(/Éligibilité aux dividendes|Dividend eligibility|Distribution de dividendes|Dividend distribution|dividendes ne sont versés que|dividends are paid only/i);
      }
    }
  });

  it("aucun texte n'écrit la répartition en dur : elle vient de TREASURY_ALLOCATION", () => {
    expect(TREASURY_POOLS.map((p) => TREASURY_ALLOCATION[p].percent)).toEqual([40, 30, 20, 10]);
    for (const [lng, lang] of Object.entries(LANGS)) {
      for (const [key, text] of Object.entries(flat(lang))) {
        expect(text, `${lng} ${key}`).not.toMatch(/40 ?%.{0,80}30 ?%|surplusPools/i);
      }
    }
  });

  it("chaque écran qui affiche TREASURY_ALLOCATION porte « proposition soumise à l'assemblée générale »", () => {
    const SRC = path.resolve(__dirname, "../..");
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) { if (entry.name !== "__tests__") walk(full); }
        else if (entry.name.endsWith(".tsx")) files.push(full);
      }
    };
    walk(SRC);
    const screens = files.filter((f) => fs.readFileSync(f, "utf8").includes("TREASURY_ALLOCATION"));
    expect(screens.length).toBeGreaterThanOrEqual(3);
    for (const f of screens) {
      expect(fs.readFileSync(f, "utf8"), path.relative(SRC, f)).toContain("cooperativeSurplus.proposal");
    }
    for (const f of files) {
      expect(fs.readFileSync(f, "utf8"), path.relative(SRC, f)).not.toMatch(/percent=\{(40|30|20|10)\}/);
    }
    expect((LANGS.fr.cooperativeSurplus as Dict).proposal).toBe("Proposition soumise à l'assemblée générale");
  });
});
