import { describe, expect, it } from "vitest";
import {
  entityMethodologyBlock, entityMethodologyIds, methodologyRelations, parseStructureParam, rankEntityMethodologies, structureParam,
} from "@/lib/entityMethodologies";
import { methodologiesPageRedirect } from "@/lib/exploreTabs";

const m = (id: string) => ({ methodology_id: id, slug: id, title: id, summary: null as string | null });
const data = {
  published: ["a", "b", "c", "d", "e"].map(m),
  uses: ["e", "f", "g"].map((id) => ({ ...m(id), note: null as string | null })),
  members: [{ ...m("h"), people: [] }],
} as any;

describe("méthodologies d'une structure", () => {
  it("six au plus, éditées puis utilisées puis pratiquées, sans doublon", () => {
    const block = entityMethodologyBlock(data);
    expect(block.published.map((x) => x.methodology_id)).toEqual(["a", "b", "c", "d", "e"]);
    expect(block.uses.map((x) => x.methodology_id)).toEqual(["f"]);
    expect(block.members).toEqual([]);
    expect(block.total).toBe(8);
    expect(entityMethodologyIds(data).size).toBe(8);
  });

  it("une méthodologie à la fois éditée et employée compte comme éditée", () => {
    expect(methodologyRelations(data).get("e")).toBe("published");
    expect(methodologyRelations(data).get("h")).toBe("members");
  });

  it("l'aperçu d'une guilde garde les quatre plus actives, membres d'ici comptant le plus", () => {
    const withPeople = { ...data, members: [{ ...m("h"), people: [{ user_id: "u1" }, { user_id: "u2" }] }] };
    const activity = new Map([
      ["c", { practitioners: 5, structures: 0 }],
      ["f", { practitioners: 1, structures: 2 }],
      ["a", { practitioners: 0, structures: 1 }],
    ]);
    const ranked = rankEntityMethodologies(withPeople, activity);
    expect(ranked.slice(0, 4)).toEqual(["h", "c", "f", "a"]);
    const block = entityMethodologyBlock(withPeople, 4, ranked);
    expect(block.published.map((x) => x.methodology_id)).toEqual(["c", "a"]);
    expect(block.uses.map((x) => x.methodology_id)).toEqual(["f"]);
    expect(block.members.map((x) => x.methodology_id)).toEqual(["h"]);
    expect(block.total).toBe(8);
  });

  it("à activité égale, la plus récemment mise à jour d'abord", () => {
    const dated = { published: [{ ...m("x"), updated_at: "2026-01-01" }, { ...m("y"), updated_at: "2026-12-01" }], uses: [], members: [] } as any;
    expect(rankEntityMethodologies(dated, new Map())).toEqual(["y", "x"]);
  });

  it("lit et écrit le filtre ?structure=", () => {
    const id = "0b6f1a2c-3d4e-4f50-8a9b-0c1d2e3f4a5b";
    expect(parseStructureParam(structureParam({ type: "GUILD", id }))).toEqual({ type: "GUILD", id });
    expect(parseStructureParam(`company:${id}`)).toEqual({ type: "COMPANY", id });
    expect(parseStructureParam("GUILD:pas-un-id")).toBeNull();
    expect(parseStructureParam("QUEST:" + id)).toBeNull();
    expect(parseStructureParam(null)).toBeNull();
  });

  it("l'ancienne page mène à l'onglet d'Explorer avec ses paramètres", () => {
    expect(methodologiesPageRedirect("?nouvelle=1")).toBe("/explore?tab=methodologies&nouvelle=1");
    expect(methodologiesPageRedirect("")).toBe("/explore?tab=methodologies");
  });
});
