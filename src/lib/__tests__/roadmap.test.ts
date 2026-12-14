import { describe, expect, it } from "vitest";
import {
  ROADMAP_DATE_PATTERN,
  ROADMAP_IN_PROGRESS,
  ROADMAP_NEXT,
  ROADMAP_RECENT,
  ROADMAP_SECTIONS,
  roadmapMonthLabel,
} from "../roadmap";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";

/** Toutes les clés feuilles d'un objet, en chemin pointé. */
function leafKeys(node: unknown, prefix = ""): string[] {
  if (node === null || typeof node !== "object") return [prefix];
  return Object.entries(node as Record<string, unknown>).flatMap(([k, v]) => leafKeys(v, prefix ? `${prefix}.${k}` : k));
}

describe("feuille de route", () => {
  it("date chaque élément de « Récemment » d'un mois YYYY-MM", () => {
    expect(ROADMAP_RECENT.length).toBeGreaterThanOrEqual(8);
    expect(ROADMAP_RECENT.length).toBeLessThanOrEqual(15);
    for (const item of ROADMAP_RECENT) expect(item.date, item.key).toMatch(ROADMAP_DATE_PATTERN);
  });

  it("range « Récemment » du plus récent au plus ancien", () => {
    const dates = ROADMAP_RECENT.map((item) => item.date as string);
    expect(dates).toEqual([...dates].sort().reverse());
  });

  it("ne date ni « En cours » ni « Ensuite »", () => {
    for (const item of [...ROADMAP_IN_PROGRESS, ...ROADMAP_NEXT]) expect(item, item.key).not.toHaveProperty("date");
    expect(ROADMAP_NEXT.length).toBeGreaterThan(0);
  });

  it("n'emploie chaque clé qu'une fois", () => {
    const keys = ROADMAP_SECTIONS.flatMap((s) => s.items.map((item) => item.key));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("a les mêmes clés en français et en anglais, avec un titre et une phrase par élément", () => {
    expect(leafKeys(fr.roadmap).sort()).toEqual(leafKeys(en.roadmap).sort());
    const items = fr.roadmap.items as Record<string, { title: string; text: string }>;
    for (const section of ROADMAP_SECTIONS) {
      expect(typeof (fr.roadmap.sections as Record<string, string>)[section.key]).toBe("string");
      for (const item of section.items) {
        expect(items[item.key]?.title, item.key).toBeTruthy();
        expect(items[item.key]?.text, item.key).toBeTruthy();
      }
    }
    // Pas de texte orphelin : chaque élément traduit est affiché.
    const shown = new Set(ROADMAP_SECTIONS.flatMap((s) => s.items.map((item) => item.key)));
    expect(Object.keys(items).filter((key) => !shown.has(key))).toEqual([]);
  });

  it("n'ouvre que des liens internes", () => {
    for (const section of ROADMAP_SECTIONS) {
      for (const item of section.items) if (item.to) expect(item.to, item.key).toMatch(/^\/[a-z]/);
    }
  });

  it("écrit le mois dans la langue de l'écran", () => {
    expect(roadmapMonthLabel("2026-12", "fr")).toBe("décembre 2026");
    expect(roadmapMonthLabel("2026-11", "en")).toBe("November 2026");
  });
});
