import { describe, expect, it } from "vitest";
import { defaultGroup, entriesOfGroup, groupsWithEntries, rankGroupOf } from "../territoryRanking";

const rows = [
  { id: "eu", level: "CONTINENT", value: 251 },
  { id: "fr", level: "NATIONAL", value: 243 },
  { id: "be", level: "NATIONAL", value: 218 },
  { id: "gl", level: "GLOBAL", value: 150 },
  { id: "joigny", level: "TOWN", value: 117 },
  { id: "paris", level: "TOWN", value: 87 },
  { id: "hameau", level: "LOCALITY", value: 90 },
  { id: "wal", level: "REGION", value: 60 },
];

describe("territoryRanking", () => {
  it("compares each territory only with territories of its level", () => {
    expect(entriesOfGroup(rows, "country").map((r) => r.id)).toEqual(["fr", "be"]);
    expect(entriesOfGroup(rows, "local").map((r) => r.id)).toEqual(["joigny", "hameau", "paris"]);
    expect(entriesOfGroup(rows, "local", 2)).toHaveLength(2);
  });

  it("leaves continents, global and unknown levels out", () => {
    expect(rankGroupOf("CONTINENT")).toBeNull();
    expect(rankGroupOf("GLOBAL")).toBeNull();
    expect(rankGroupOf(null)).toBeNull();
    expect(groupsWithEntries(rows)).toEqual(["local", "region", "country"]);
  });

  it("opens towns and villages first, or the first level present", () => {
    expect(defaultGroup(["local", "country"])).toBe("local");
    expect(defaultGroup(["region", "country"])).toBe("region");
    expect(defaultGroup([])).toBe("local");
  });
});
