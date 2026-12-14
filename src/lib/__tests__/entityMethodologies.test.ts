import { describe, expect, it } from "vitest";
import { entityMethodologyBlock, entityMethodologyIds, parseStructureParam, structureParam } from "@/lib/entityMethodologies";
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
