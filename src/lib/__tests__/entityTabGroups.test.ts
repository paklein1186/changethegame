import { describe, expect, it } from "vitest";
import { COMPANY_TAB_GROUPS, TERRITORY_TAB_GROUPS, entityTabGroupOf } from "@/lib/entityTabGroups";
import { TERRITORY_NEEDS_TAB } from "@/lib/territoryNeeds";
import fr from "@/i18n/fr.json";

const ORDER = ["about", "work", "network", "activity", "more"];

describe("onglets communs des entités", () => {
  it("garde les neuf onglets de l'organisation, une fois chacun, dans l'ordre commun", () => {
    const all = COMPANY_TAB_GROUPS.flatMap((g) => [...g.tabs]);
    expect(new Set(all).size).toBe(all.length);
    expect([...all].sort()).toEqual(["ai-chat", "jobs", "members", "overview", "partnerships", "quests", "services", "trust", "wall"]);
    expect(COMPANY_TAB_GROUPS.map((g) => g.key)).toEqual(ORDER);
  });

  it("garde les huit onglets du territoire", () => {
    const all = TERRITORY_TAB_GROUPS.flatMap((g) => [...g.tabs]);
    expect([...all].sort()).toEqual(["admin", "ecosystem", "graph", "intelligence", "living", TERRITORY_NEEDS_TAB, "portal", "quests"].sort());
    const keys = TERRITORY_TAB_GROUPS.map((g) => g.key);
    expect(keys).toEqual(ORDER.filter((k) => keys.includes(k as never)));
  });

  it("retrouve le groupe d'une ancienne adresse et nomme chaque groupe", () => {
    expect(entityTabGroupOf(COMPANY_TAB_GROUPS, "trust").key).toBe("network");
    expect(entityTabGroupOf(TERRITORY_TAB_GROUPS, "needs").key).toBe("work");
    expect(entityTabGroupOf(COMPANY_TAB_GROUPS, "inconnu").key).toBe("about");
    for (const k of ORDER) expect((fr.entityTabs as Record<string, string>)[k]).toBeTruthy();
  });
});
