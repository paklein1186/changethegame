import { describe, expect, it } from "vitest";
import { groupAssumedNeeds } from "@/lib/assumedNeeds";

const n = (id: string, quest_id: string, priority = 2) => ({ id, quest_id, label: id, category: "GENERAL", kind: "implied", reason: null as string | null, priority });

describe("groupAssumedNeeds", () => {
  it("groups by quest, fullest quest first, urgent needs first", () => {
    const g = groupAssumedNeeds([n("a", "q1"), n("b", "q2", 3), n("c", "q2", 1), n("d", "q3")]);
    expect(g.map((x) => x.questId)).toEqual(["q2", "q1", "q3"]);
    expect(g[0].items.map((x) => x.id)).toEqual(["c", "b"]);
  });
});
