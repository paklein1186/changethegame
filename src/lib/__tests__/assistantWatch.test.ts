import { describe, expect, it } from "vitest";
import { cadenceCron, cleanSources, isWatchLimitError, watchPrompt } from "../assistantWatch";

describe("assistantWatch", () => {
  it("propose un rythme par cadence", () => {
    expect(cadenceCron("quotidienne")).toBe("0 8 * * *");
    expect(cadenceCron("hebdomadaire")).toBe("0 8 * * 1");
    expect(cadenceCron("mensuelle")).toBe("0 8 1 * *");
  });

  it("ne garde que des adresses https, sans doublon", () => {
    expect(cleanSources([
      { url: "https://exemple.org/actus", label: "Actus" },
      { url: "http://exemple.org" },
      { url: "HTTPS://EXEMPLE.ORG/actus" },
      { url: "https://exemple.org/actus" },
      { url: "javascript:alert(1)" },
      "texte",
    ])).toEqual([{ url: "https://exemple.org/actus", label: "Actus" }]);
  });

  it("la consigne relit le contexte et finit par le journal", () => {
    const p = watchPrompt({ id: "w1", label: "Réseau" });
    expect(p).toContain("get_watch avec watch_id w1");
    expect(p).toContain("propose_quest_items");
    expect(p).toContain("log_watch_run avec watch_id w1");
    expect(p).toContain("interne");
    expect(p).toContain("conversations passées");
  });

  it("la consigne demande de vraies recherches, même sans quête suivie", () => {
    const p = watchPrompt({ id: "w1", label: "Réseau" });
    expect(p).toContain("recherche web");
    expect(p).toContain("aucune quête");
  });

  it("reconnaît le refus d'une 4e veille active", () => {
    expect(isWatchLimitError({ message: "3 veilles actives au plus : mettez-en une en pause", hint: "active_limit" })).toBe(true);
    expect(isWatchLimitError({ message: "x", hint: "active_limit" })).toBe(true);
    expect(isWatchLimitError({ message: "Guilde introuvable" })).toBe(false);
    expect(isWatchLimitError(null)).toBe(false);
  });
});
