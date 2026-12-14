import { describe, expect, it } from "vitest";
import { subtaskContributionRow } from "@/lib/subtaskContribution";

const ENUM = ["TIME", "EXPENSES", "SUPPLIES", "EQUIPMENT", "FACILITIES", "SALES", "ROYALTY", "FINDERS_FEE", "OTHER"];

describe("contribution d'une sous-tâche faite", () => {
  it("est du temps rattaché à la sous-tâche, avec un type que l'enum accepte", () => {
    const row = subtaskContributionRow({ id: "s1", title: "Monter le stand", quest_id: "q1", contribution_weight: 2 }, "u1", "g1");
    expect(ENUM).toContain(row.contribution_type);
    expect(row).toMatchObject({ subtask_id: "s1", quest_id: "q1", guild_id: "g1", title: "✓ Monter le stand", weight_factor: 2, weighted_units: 2, half_days: 1 });
  });

  it("pèse 1 sans poids valable", () => {
    expect(subtaskContributionRow({ id: "s1", quest_id: "q1", contribution_weight: null }, "u1", null).weighted_units).toBe(1);
    expect(subtaskContributionRow({ id: "s1", quest_id: "q1", contribution_weight: "0" }, "u1", null).weight_factor).toBe(1);
  });
});
