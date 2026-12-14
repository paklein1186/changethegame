import { describe, expect, it } from "vitest";
import { acceptNeedSuggestions, groupAssumedNeeds } from "@/lib/assumedNeeds";

const n = (id: string, quest_id: string, priority = 2) => ({ id, quest_id, label: id, category: "GENERAL", kind: "implied", reason: null as string | null, priority });

describe("groupAssumedNeeds", () => {
  it("groups by quest, fullest quest first, urgent needs first", () => {
    const g = groupAssumedNeeds([n("a", "q1"), n("b", "q2", 3), n("c", "q2", 1), n("d", "q3")]);
    expect(g.map((x) => x.questId)).toEqual(["q2", "q1", "q3"]);
    expect(g[0].items.map((x) => x.id)).toEqual(["c", "b"]);
  });
});

describe("acceptNeedSuggestions", () => {
  it("accepte chaque besoin et compte les refus sans s'arrêter", async () => {
    const seen: string[] = [];
    const res = await acceptNeedSuggestions(async (id) => {
      seen.push(id);
      if (id === "b") return { error: new Error("Not allowed") };
      if (id === "c") throw new Error("réseau");
      return { error: null };
    }, ["a", "b", "c", "d"]);
    expect(seen).toEqual(["a", "b", "c", "d"]);
    expect(res).toEqual({ added: 2, failed: 2 });
  });
});
