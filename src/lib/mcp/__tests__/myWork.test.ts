import { describe, expect, it } from "vitest";
import { contributionRow, draftList, isAssignee, isDone, questStatusPlan, skillGroupIds, subtaskEdit } from "../myWork";
import { subtaskContributionRow } from "@/lib/subtaskContribution";

describe("MCP : mes compétences", () => {
  const mine = [
    { id: "a", label: "Facilitation", label_i18n: { fr: "Facilitation", en: "Facilitation" }, status: "confirmed" },
    { id: "b", label: "Facilitation", label_i18n: { en: "Facilitation" }, status: "inferred" },
    { id: "c", label: "Gestion de projet", label_i18n: { en: "Project management" }, status: "confirmed" },
    { id: "d", label: "Project management", label_i18n: {}, status: "inferred" },
    { id: "e", label: "Comptabilité", label_i18n: {}, status: "confirmed" },
    { id: "f", label: "Gestion de projet", is_domain: true },
  ];

  it("acts on the same skill found in both languages, like the profile's groups", () => {
    expect(skillGroupIds(mine[0], mine).sort()).toEqual(["a", "b"]);
    expect(skillGroupIds(mine[2], mine).sort()).toEqual(["c", "d"]);
  });

  it("never touches another skill or a former domain", () => {
    expect(skillGroupIds(mine[4], mine)).toEqual(["e"]);
    expect(skillGroupIds(mine[2], mine)).not.toContain("f");
  });
});

describe("MCP : mes sous-tâches", () => {
  it("recognises an assignee in the list or in the former column", () => {
    expect(isAssignee({ assignee_user_ids: ["u1", "u2"] }, "u2")).toBe(true);
    expect(isAssignee({ assignee_user_id: "u1", assignee_user_ids: [] }, "u1")).toBe(true);
    expect(isAssignee({ assignee_user_ids: ["u1"] }, "u3")).toBe(false);
    expect(isAssignee({ assignee_user_ids: [] }, "")).toBe(false);
  });

  it("reads done in either case", () => {
    expect(isDone({ status: "DONE" })).toBe(true);
    expect(isDone({ status: "done" })).toBe(true);
    expect(isDone({ status: "IN_PROGRESS" })).toBe(false);
  });

  it("keeps title, description, due date and progress, and explains every refusal", () => {
    expect(subtaskEdit({ title: "  Monter le stand ", description: "", due_date: "2027-01-15", status: "in_progress" }).patch)
      .toEqual({ title: "Monter le stand", description: null, due_date: "2027-01-15", status: "IN_PROGRESS" });
    expect(subtaskEdit({ due_date: null }).patch).toEqual({ due_date: null });
    const { patch, rejected } = subtaskEdit({ title: "x", due_date: "2027-02-30", status: "DONE", description: "à compléter" });
    expect(patch).toEqual({});
    expect(rejected).toHaveLength(4);
    expect(rejected.join(" ")).toContain("complete_my_subtask");
  });

  it("ignores what was not asked", () => {
    expect(subtaskEdit({ title: undefined, status: undefined })).toEqual({ patch: {}, rejected: [] });
  });

  it("records the same contribution as the home task board and the quest page", () => {
    const subtask = { id: "s1", title: "Monter le stand", quest_id: "q1", contribution_weight: 2 };
    expect(contributionRow(subtask, "u1", "g1")).toEqual(subtaskContributionRow(subtask, "u1", "g1"));
    const plain = { id: "s2", quest_id: "q2", contribution_weight: null as number | null };
    expect(contributionRow(plain, "u1", null)).toEqual(subtaskContributionRow(plain, "u1", null));
  });
});

describe("MCP : statut d'une quête", () => {
  const open = { id: "q1", status: "OPEN", closed_at: null as string | null };

  it("changes status and draft flag together, as the settings do", () => {
    expect(questStatusPlan(open, "DRAFT").patch).toEqual({ status: "DRAFT", is_draft: true });
    expect(questStatusPlan({ ...open, status: "DRAFT" }, "ACTIVE").patch).toEqual({ status: "ACTIVE", is_draft: false });
  });

  it("leaves finishing, cancelling and reopening to the quest's settings", () => {
    for (const next of ["COMPLETED", "CANCELLED"]) {
      const plan = questStatusPlan(open, next);
      expect(plan.patch).toBeNull();
      expect(plan.refusal).toBeTruthy();
      expect(plan.settings_url).toBe("https://changethegame.xyz/quests/q1/settings");
    }
    expect(questStatusPlan({ ...open, status: "COMPLETED" }, "OPEN").refusal).toContain("closed");
    expect(questStatusPlan({ ...open, closed_at: "2026-12-01" }, "ACTIVE").refusal).toContain("closed");
    expect(questStatusPlan(open, "ARCHIVED").refusal).toContain("Unknown");
  });

  it("does nothing when the status is already the one asked", () => {
    expect(questStatusPlan(open, "OPEN")).toMatchObject({ patch: null, refusal: "", unchanged: true });
  });
});

describe("MCP : mes dossiers d'intégration", () => {
  it("returns the organisation's name and the review link, nothing else of the draft", () => {
    const list = draftList([
      { id: "d1", organisation: " Réseau des lieux ", updated_at: "2026-12-10", held_at: null, expires_at: "2027-01-09", payload: { secret: 1 } },
      { id: "d2", organisation: null, updated_at: "2026-12-11", held_at: "2026-12-12", expires_at: "2027-01-10" },
    ]);
    expect(list[0]).toEqual({ id: "d1", organisation: "Réseau des lieux", updated_at: "2026-12-10", held: false, held_at: null,
      expires_at: "2027-01-09", review_url: "https://changethegame.xyz/integrer/d1" });
    expect(list[1]).toMatchObject({ organisation: null, held: true });
    expect(JSON.stringify(list)).not.toContain("secret");
    expect(draftList(null)).toEqual([]);
  });
});
