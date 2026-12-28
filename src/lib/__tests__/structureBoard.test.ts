import { describe, expect, it } from "vitest";
import { groupStructures, pendingFor, type StructureItem } from "@/lib/structureBoard";
import type { PendingAction } from "@/lib/pendingActions";

const s = (over: Partial<StructureItem>): StructureItem => ({ type: "guild", id: "g", name: "Guilde", logo: null, role: "MEMBER", pending: [], ...over });
const p = (over: Partial<PendingAction>): PendingAction => ({ kind: "guild_application", context_type: "GUILD", context_id: "g1", context_name: null, total: 1, first_id: "x", ...over });

describe("Mon espace › Structures", () => {
  it("rattache les demandes à leur structure, par type et id", () => {
    const actions = [p({}), p({ context_id: "g2" }), p({ kind: "link_entity", context_type: "COMPANY", context_id: "g1" })];
    expect(pendingFor("guild", "g1", actions)).toHaveLength(1);
    expect(pendingFor("company", "g1", actions)[0].kind).toBe("link_entity");
    expect(pendingFor("guild", "g3", null)).toEqual([]);
  });

  it("met d'abord ce qui attend, puis ce que la personne administre, puis le reste", () => {
    const groups = groupStructures([
      s({ id: "m", name: "Membre" }),
      s({ id: "a", name: "Admin", role: "ADMIN" }),
      s({ id: "w", name: "Attend", role: "ADMIN", pending: [p({ total: 3 })] }),
    ]);
    expect(groups.map((g) => [g.key, g.items.map((i) => i.id)])).toEqual([["attention", ["w"]], ["admin", ["a"]], ["member", ["m"]]]);
  });

  it("replie les structures dont la personne est seulement membre quand elles sont nombreuses", () => {
    const many = Array.from({ length: 8 }, (_, i) => s({ id: `m${i}`, name: `M${i}` }));
    expect(groupStructures([s({ id: "a", role: "OWNER" }), ...many]).at(-1)).toMatchObject({ key: "member", collapsed: true });
    // Seules, elles restent ouvertes : il n'y a rien d'autre à montrer.
    expect(groupStructures(many)[0].collapsed).toBe(false);
  });
});
