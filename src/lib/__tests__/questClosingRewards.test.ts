import { describe, expect, it } from "vitest";
import { questCompletionRewards, validatedTaskRewards } from "@/lib/questClosingRewards";
import { isCloseConfirmed, closePreview } from "@/lib/mcp/myWork";

const quest = { id: "q1", title: "Jardin", created_by_user_id: "c", credit_reward: 5, credit_budget: 20 };

describe("récompenses de clôture", () => {
  it("fait valoir la clôture auprès de la base, sans montant ni bénéficiaire, puis dépense le budget", () => {
    const ops = questCompletionRewards(quest, "lead");
    expect(ops[0]).toEqual({ op: "claim", kind: "quest_completed", entityId: "q1" });
    expect(ops.filter((o) => o.op === "spend")).toEqual([expect.objectContaining({ userId: "lead", amount: 20 })]);
    expect(questCompletionRewards({ ...quest, credit_budget: 0 }, "lead")).toHaveLength(1);
  });

  it("fait valoir chaque tâche validée comme une tâche cochée, sans montant", () => {
    const ops = validatedTaskRewards([{ id: "t1", title: "Semer", credit_reward: 0, people: ["a", "b"] }, { id: "t2", title: "Arroser", credit_reward: 3, people: ["a"] }]);
    expect(ops).toEqual([
      { op: "claim", kind: "subtask_completed", entityId: "t1" },
      { op: "claim", kind: "subtask_completed", entityId: "t2" },
    ]);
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
