import { describe, expect, it } from "vitest";
import { cadenceCron, cleanSources, watchPrompt } from "../assistantWatch";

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
});
