import { describe, expect, it } from "vitest";
import { selectDigestNeeds, type DigestNeed } from "../digestNeeds";

const need = (id: string, quest: string, guild: string | null, created: string, mine = false): DigestNeed =>
  ({ need_id: id, title: id, quest_id: quest, guild_id: guild, created_at: created, is_mine: mine });
const rows = [
  need("a", "q1", "g1", "2026-11-01"),
  need("b", "q1", "g1", "2026-11-20"),
  need("c", "q2", "g2", "2026-11-10"),
  need("d", "q3", null, "2026-11-30"),
  need("mine", "q4", "g1", "2026-12-01", true),
];

describe("digest needs", () => {
  it("never pushes the person's own needs", () => {
    for (const mode of ["guilds", "recent", "random"] as const) {
      expect(selectDigestNeeds(rows, mode, { guildIds: new Set(["g1"]), seed: 7 }).map((r) => r.need_id)).not.toContain("mine");
    }
  });
  it("keeps only the needs of the person's guilds, newest first", () => {
    expect(selectDigestNeeds(rows, "guilds", { guildIds: new Set(["g1"]) }).map((r) => r.need_id)).toEqual(["b", "a"]);
    expect(selectDigestNeeds(rows, "guilds", {})).toEqual([]);
  });
  it("puts one need per quest first when sorting by date", () => {
    expect(selectDigestNeeds(rows, "recent", {}).map((r) => r.need_id)).toEqual(["d", "b", "c", "a"]);
  });
  it("ranks popular needs by proposals, participants then followers, and drops needs nobody noticed", () => {
    const popularity = {
      proposals: new Map([["c", 1]]),
      participants: new Map([["q1", 2]]),
      followers: new Map([["q3", 1]]),
    };
    expect(selectDigestNeeds(rows, "popular", { popularity }).map((r) => r.need_id)).toEqual(["b", "c", "d", "a"]);
  });
  it("draws a stable random selection for one seed and a different one for another", () => {
    const many = Array.from({ length: 12 }, (_, i) => need(`n${i}`, `q${i}`, null, "2026-11-01"));
    const pick = (seed: number) => selectDigestNeeds(many, "random", { seed }).map((r) => r.need_id);
    expect(pick(3)).toEqual(pick(3));
    expect(pick(3).slice(0, 3)).not.toEqual(pick(99).slice(0, 3));
    expect([...pick(3)].sort()).toEqual(many.map((r) => r.need_id).sort());
  });
});
