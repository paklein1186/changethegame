import { describe, expect, it } from "vitest";
import { questCompletionRewards, validatedTaskRewards } from "@/lib/questClosingRewards";
import { isCloseConfirmed, closePreview } from "@/lib/mcp/myWork";

const quest = { id: "q1", title: "Jardin", created_by_user_id: "c", credit_reward: 5, credit_budget: 20 };

describe("récompenses de clôture", () => {
  it("donne l'XP de la personne qui a créé la quête, des participants acceptés, leurs crédits, et dépense le budget", () => {
    const ops = questCompletionRewards(quest, [{ user_id: "c", status: "ACCEPTED" }, { user_id: "a", status: "ACCEPTED" }, { user_id: "p", status: "PENDING" }], "lead");
    expect(ops.filter((o) => o.op === "xp").map((o) => [o.userId, o.type])).toEqual([["c", "QUEST_COMPLETED_CREATOR"], ["a", "QUEST_COMPLETED_USER"]]);
    expect(ops.filter((o) => o.op === "credits").map((o) => o.userId)).toEqual(["c", "a"]);
    expect(ops.filter((o) => o.op === "spend")).toEqual([expect.objectContaining({ userId: "lead", amount: 20 })]);
  });

  it("récompense chaque personne d'une tâche validée comme une tâche cochée", () => {
    const ops = validatedTaskRewards([{ id: "t1", title: "Semer", credit_reward: 0, people: ["a", "b"] }, { id: "t2", title: "Arroser", credit_reward: 3, people: ["a"] }]);
    expect(ops.map((o) => `${o.op}:${o.userId}:${o.relatedEntityId}`)).toEqual(["xp:a:t1", "xp:b:t1", "xp:a:t2", "credits:a:t2"]);
  });
});

describe("confirmation CLOSE du connecteur", () => {
  it("n'accepte que CLOSE en capitales", () => {
    expect(isCloseConfirmed("CLOSE")).toBe(true);
    expect(isCloseConfirmed("  CLOSE ")).toBe(true);
    for (const t of ["close", "Close", "oui", "CLOSE !", "", null]) expect(isCloseConfirmed(t)).toBe(false);
  });

  it("résume les sous-tâches avant la clôture", () => {
    expect(closePreview({ id: "q1", title: "Jardin", status: "ACTIVE" }, ["DONE", null, "TODO"]))
      .toMatchObject({ subtasks_total: 3, subtasks_done: 1, subtasks_unfinished: 2 });
  });
});
