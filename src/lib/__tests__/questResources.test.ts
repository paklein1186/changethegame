import { describe, expect, it } from "vitest";
import { cleanOffers, isResourceKind, sortResources, type QuestResource } from "@/lib/questResources";

const row = (over: Partial<QuestResource>): QuestResource => ({
  id: "r", quest_id: "q", kind: "autre", title: "x", description: null, offered_by: null, capability_id: null,
  source: "projet", created_at: "2026-12-12T10:00:00Z", ...over,
});

describe("ressources d'une quête", () => {
  it("met celles du projet avant ce que chacun apporte, les plus récentes d'abord", () => {
    const sorted = sortResources([
      row({ id: "m1", offered_by: "u1", created_at: "2026-12-12T12:00:00Z" }),
      row({ id: "p1", created_at: "2026-12-10T10:00:00Z" }),
      row({ id: "p2", created_at: "2026-12-11T10:00:00Z" }),
    ]);
    expect(sorted.map((r) => r.id)).toEqual(["p2", "p1", "m1"]);
  });

  it("n'envoie ni ligne vide ni doublon, et garde une compétence par son id seulement", () => {
    expect(cleanOffers([
      { kind: "materiel", title: " Remorque " },
      { kind: "materiel", title: "remorque" },
      { title: "  " },
      { capability_id: "c1", title: "ignoré" },
      { capability_id: "c1" },
    ])).toEqual([{ kind: "materiel", title: "Remorque", description: undefined }, { capability_id: "c1" }]);
  });

  it("limite à dix propositions et reconnaît les types", () => {
    expect(cleanOffers(Array.from({ length: 12 }, (_, i) => ({ title: `r${i}` })))).toHaveLength(10);
    expect(isResourceKind("lieu")).toBe(true);
    expect(isResourceKind("fusée")).toBe(false);
  });
});
