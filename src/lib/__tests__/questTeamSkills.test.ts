import { describe, expect, it } from "vitest";
import { groupTeamSkills, type TeamSkill } from "@/lib/questTeamSkills";

const row = (p: Partial<TeamSkill>): TeamSkill => ({
  user_id: "u", name: "Camille", avatar_url: null, capability_id: "c", label: "x", sector_topic_id: null,
  need_id: null, need_label: null, similarity: null, ...p,
});

describe("groupTeamSkills", () => {
  it("puts needs covered by the team first, then the other skills by sector", () => {
    const g = groupTeamSkills([
      row({ capability_id: "a", need_id: "n1", need_label: "Animer", similarity: 0.5 }),
      row({ capability_id: "b", need_id: "n2", need_label: "Financer", similarity: 0.8 }),
      row({ capability_id: "c", sector_topic_id: "s1" }),
      row({ capability_id: "d" }),
      row({ capability_id: "e", sector_topic_id: "s1" }),
    ]);
    expect(g.byNeed.map((n) => n.needId)).toEqual(["n2", "n1"]);
    expect(g.bySector.map((s) => [s.sectorId, s.skills.map((x) => x.capability_id)])).toEqual([["s1", ["c", "e"]], [null, ["d"]]]);
  });
});
