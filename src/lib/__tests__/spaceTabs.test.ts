import { describe, expect, it } from "vitest";
import { SPACE_GROUPS, assistantPendingCount, spaceGroupOf } from "@/lib/spaceTabs";

describe("Mon espace en sept onglets", () => {
  it("garde les treize anciens onglets, chacun dans un seul groupe", () => {
    const all = SPACE_GROUPS.flatMap((g) => [...g.tabs]);
    expect(SPACE_GROUPS).toHaveLength(7);
    expect(new Set(all).size).toBe(all.length);
    expect(all.sort()).toEqual(["assistant", "bookings", "calendar", "contributions", "courses", "drafts", "ideas", "quests", "services", "starred", "tasks", "teams", "wallet"]);
  });

  it("met l'assistant en 2e position, dans son propre onglet", () => {
    expect(SPACE_GROUPS[1]).toEqual({ key: "assistant", tabs: ["assistant"] });
    expect(spaceGroupOf("assistant").key).toBe("assistant");
  });

  it("retrouve le groupe d'une ancienne adresse", () => {
    expect(spaceGroupOf("wallet").key).toBe("wallet");
    expect(spaceGroupOf("bookings").key).toBe("services");
    expect(spaceGroupOf("drafts").key).toBe("quests");
    expect(spaceGroupOf("inconnu").key).toBe("tasks");
  });

  it("compte ce qui attend dans l'onglet Assistant", () => {
    expect(assistantPendingCount([
      { kind: "assistant_proposal", total: 3 }, { kind: "need_suggestion", total: 450 }, { kind: "booking", total: 2 },
    ])).toBe(453);
    expect(assistantPendingCount(undefined)).toBe(0);
  });
});
