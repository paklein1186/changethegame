import { describe, expect, it } from "vitest";
import { SPACE_GROUPS, spaceGroupOf } from "@/lib/spaceTabs";

describe("Mon espace en six onglets", () => {
  it("garde les treize anciens onglets, chacun dans un seul groupe", () => {
    const all = SPACE_GROUPS.flatMap((g) => [...g.tabs]);
    expect(SPACE_GROUPS).toHaveLength(6);
    expect(new Set(all).size).toBe(all.length);
    expect(all.sort()).toEqual(["assistant", "bookings", "calendar", "contributions", "courses", "drafts", "ideas", "quests", "services", "starred", "tasks", "teams", "wallet"]);
  });

  it("retrouve le groupe d'une ancienne adresse", () => {
    expect(spaceGroupOf("wallet").key).toBe("wallet");
    expect(spaceGroupOf("bookings").key).toBe("services");
    expect(spaceGroupOf("drafts").key).toBe("quests");
    expect(spaceGroupOf("inconnu").key).toBe("tasks");
  });
});
