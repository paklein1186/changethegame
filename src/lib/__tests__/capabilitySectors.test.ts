import { describe, expect, it } from "vitest";
import { arrangeBySector, sectorGroupIds, shownSector } from "@/lib/capabilitySectors";

const cap = (id: string, sector: string | null, confirmed = false) => ({ id, ids: [id, `${id}-en`], sector_topic_id: sector, sector_confirmed: confirmed });

describe("secteurs de compétences", () => {
  it("range par secteur, les plus fournis d'abord, sans secteur à la fin", () => {
    const groups = arrangeBySector([cap("a", "eau", true), cap("b", null), cap("c", "energie", true), cap("d", "energie")], true);
    expect(groups.map((g) => [g.sectorId, g.items.map((i) => i.id), g.proposed])).toEqual([
      ["energie", ["c", "d"], true],
      ["eau", ["a"], false],
      [null, ["b"], false],
    ]);
  });

  it("ne montre à un visiteur que les secteurs validés", () => {
    expect(shownSector(cap("a", "eau"), false)).toBeNull();
    expect(shownSector(cap("a", "eau", true), false)).toBe("eau");
    expect(arrangeBySector([cap("a", "eau"), cap("b", null)], false).map((g) => g.sectorId)).toEqual([null]);
  });

  it("valide un groupe sur toutes ses lignes, langues comprises", () => {
    const [g] = arrangeBySector([cap("a", "eau"), cap("b", "eau")], true);
    expect(sectorGroupIds(g)).toEqual(["a", "a-en", "b", "b-en"]);
  });
});
