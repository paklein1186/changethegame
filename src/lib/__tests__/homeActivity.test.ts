import { describe, expect, it } from "vitest";
import { DEFAULT_QUEST_SORT, isOverdue, isQuestSort, postExcerpt, questLevelKey, sortActiveQuests, type ActiveQuest } from "@/lib/homeActivity";

const quest = (title: string, o: Partial<ActiveQuest>): ActiveQuest => ({
  quest_id: title, title, status: "OPEN", guild_id: null, guild_name: null, my_level: "equipe",
  last_update_title: null, last_update_at: null, open_needs: 0, my_open_tasks: 0, next_task_title: null,
  next_task_due: null, last_activity_at: null, last_viewed_at: null, activity_30d: 0, quest_created_at: null, ...o,
});
const titles = (l: ActiveQuest[]) => l.map((q) => q.title);

describe("homeActivity", () => {
  it("lit un niveau inconnu ou ancien comme l'équipe", () => {
    expect(questLevelKey("lead")).toBe("lead");
    expect(questLevelKey("contributeur")).toBe("contributeur");
    expect(questLevelKey("equipe")).toBe("equipe");
    expect(questLevelKey(null)).toBe("equipe");
    expect(questLevelKey("OWNER")).toBe("equipe");
  });

  it("réduit un post à une ligne et remplace les mentions par le nom", () => {
    expect(postExcerpt("Merci @[Alex](abc-123)\n pour   l'aide")).toBe("Merci Alex pour l'aide");
    const long = postExcerpt("a ".repeat(100), 20);
    expect(long.length).toBeLessThanOrEqual(20);
    expect(long.endsWith("…")).toBe(true);
    expect(postExcerpt(null)).toBe("");
  });

  it("signale une échéance dépassée, pas celle du jour", () => {
    const today = new Date("2026-12-11T15:00:00");
    expect(isOverdue("2026-12-10", today)).toBe(true);
    expect(isOverdue("2026-12-11", today)).toBe(false);
    expect(isOverdue("2026-12-20", today)).toBe(false);
    expect(isOverdue(null, today)).toBe(false);
  });

  describe("tri des quêtes en cours", () => {
    const list = [
      quest("A", { last_viewed_at: "2026-12-01T10:00:00Z", activity_30d: 2, quest_created_at: "2026-01-01T00:00:00Z", last_activity_at: "2026-11-01T00:00:00Z", my_open_tasks: 1, next_task_due: "2026-12-20" }),
      quest("B", { last_viewed_at: null, activity_30d: 9, quest_created_at: "2026-12-10T00:00:00Z", last_activity_at: "2026-12-10T00:00:00Z" }),
      quest("C", { last_viewed_at: "2026-12-11T09:00:00Z", activity_30d: 0, quest_created_at: "2025-06-01T00:00:00Z", last_activity_at: "2025-06-01T00:00:00Z", my_open_tasks: 3 }),
      quest("D", { last_viewed_at: null, activity_30d: 2, quest_created_at: "2026-06-01T00:00:00Z", last_activity_at: "2026-12-11T00:00:00Z", my_open_tasks: 1, next_task_due: "2026-12-12" }),
    ];
    it("dernières consultées, puis les jamais ouvertes par dernière activité", () => {
      expect(titles(sortActiveQuests(list, "viewed"))).toEqual(["C", "A", "D", "B"]);
    });
    it("plus actives, à égalité la dernière activité", () => {
      expect(titles(sortActiveQuests(list, "active"))).toEqual(["B", "D", "A", "C"]);
    });
    it("plus récemment créées", () => {
      expect(titles(sortActiveQuests(list, "recent"))).toEqual(["B", "D", "A", "C"]);
    });
    it("plus de tâches à faire, à égalité l'échéance la plus proche", () => {
      expect(titles(sortActiveQuests(list, "todo"))).toEqual(["C", "D", "A", "B"]);
    });
    it("trie par défaut sur le plus de tâches à faire", () => {
      expect(DEFAULT_QUEST_SORT).toBe("todo");
      expect(titles(sortActiveQuests(list, DEFAULT_QUEST_SORT))[0]).toBe("C");
    });
    it("ne modifie pas la liste reçue et reconnaît les tris", () => {
      sortActiveQuests(list, "recent");
      expect(titles(list)).toEqual(["A", "B", "C", "D"]);
      expect(isQuestSort("todo")).toBe(true);
      expect(isQuestSort("alpha")).toBe(false);
    });
  });
});
