import { describe, expect, it } from "vitest";
import { attention, groupQuests, type QuestBoardItem } from "@/lib/questBoard";

const q = (over: Partial<QuestBoardItem>): QuestBoardItem => ({
  id: over.id ?? "q", title: "Quête", status: "ACTIVE", image: null, guildId: null, guildName: null, guildLogo: null,
  level: "equipe", myOpenTasks: 0, openNeeds: 0, suggestions: 0, responses: 0, lastActivity: null, pinned: false, isClient: false, ...over,
});

describe("Mon espace › Quêtes", () => {
  it("ne compte que mes tâches et les réponses à décider, pas les besoins supposés ni les besoins ouverts", () => {
    expect(attention(q({ openNeeds: 2, level: "lead", suggestions: 5 }))).toBe(0);
    expect(attention(q({ myOpenTasks: 1 }))).toBe(2);
    expect(attention(q({ responses: 1, myOpenTasks: 1 }))).toBe(5);
  });

  it("met en tête ce qui demande une action, puis le reste, et replie les terminées", () => {
    const groups = groupQuests([
      q({ id: "calme", lastActivity: "2026-12-20" }),
      q({ id: "taches", myOpenTasks: 1 }),
      q({ id: "valider", responses: 1, level: "lead" }),
      q({ id: "finie", status: "COMPLETED" }),
    ], "todo");
    expect(groups.map((g) => g.key)).toEqual(["todo", "active", "closed"]);
    expect(groups[0].items.map((i) => i.id)).toEqual(["valider", "taches"]);
    expect(groups[2].collapsed).toBe(true);
  });

  it("garde les épinglées en tête dans toutes les vues", () => {
    for (const view of ["todo", "guild", "recent"] as const) {
      expect(groupQuests([q({ id: "a" }), q({ id: "p", pinned: true })], view)[0]).toMatchObject({ key: "pinned" });
    }
  });

  it("regroupe par guilde, la plus chargée d'abord, les quêtes sans guilde à la fin", () => {
    const groups = groupQuests([
      q({ id: "1", guildId: "g1", guildName: "Calme" }),
      q({ id: "2", guildId: "g2", guildName: "Chargée", myOpenTasks: 3 }),
      q({ id: "3" }),
    ], "guild");
    expect(groups.map((g) => g.key)).toEqual(["guild:g2", "guild:g1", "noguild"]);
  });

  it("trie par dernière modification dans la vue récente", () => {
    const groups = groupQuests([q({ id: "vieux", lastActivity: "2026-01-01" }), q({ id: "neuf", lastActivity: "2026-12-01" })], "recent");
    expect(groups[0].items.map((i) => i.id)).toEqual(["neuf", "vieux"]);
  });
});
