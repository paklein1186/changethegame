import { describe, expect, it } from "vitest";
import { arrangeBySector, featuredSkills, sectorGroupIds, shownSector, topSectors } from "@/lib/capabilitySectors";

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

describe("topSectors", () => {
  it("keeps the fullest confirmed sectors only", () => {
    const c = (id: string, s: string | null, ok = true) => ({ id, sector_topic_id: s, sector_confirmed: ok });
    const top = topSectors([c("a", "ia"), c("b", "terr"), c("c", "terr"), c("d", "eau"), c("e", "eau"), c("f", "eau"),
      c("g", "agri", false), c("h", "agri", false), c("i", "agri", false), c("j", "agri", false), c("k", null)], 2);
    expect(top.map((g) => [g.sectorId, g.items.length])).toEqual([["eau", 3], ["terr", 2]]);
  });
});

describe("featuredSkills", () => {
  it("starts with the fullest sector and keeps unsectored skills last", () => {
    const c = (id: string, s: string | null) => ({ id, sector_topic_id: s, sector_confirmed: true });
    expect(featuredSkills([c("a", null), c("b", "eau"), c("c", "ia"), c("d", "eau")], 3).map((x) => x.id)).toEqual(["b", "d", "c"]);
  });
});
