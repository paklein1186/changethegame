import { describe, expect, it } from "vitest";
import { inspirationHref, inspirationReasons, pickInspirations, type Inspiration } from "@/lib/inspirations";

const item = (id: string, reasons: Inspiration["reasons"] = { themes: ["Alimentation"] }): Inspiration => ({
  kind: "quest", id, name: id, picture: null, description: null, guild_name: null, reasons, score: 1, last_active: null,
});

describe("inspirations", () => {
  it("tire parmi les plus proches seulement, de façon stable pour un même affichage", () => {
    const rows = Array.from({ length: 30 }, (_, i) => item(`q${i}`));
    const a = pickInspirations(rows, 42, 4);
    expect(a).toHaveLength(4);
    expect(pickInspirations(rows, 42, 4)).toEqual(a);
    // Jamais au-delà du premier tiers (3 × 4 = les 12 plus proches).
    expect(a.every((r) => Number(r.id.slice(1)) < 12)).toBe(true);
    expect(pickInspirations(rows, 7, 4).map((r) => r.id)).not.toEqual(a.map((r) => r.id));
  });

  it("montre d'abord ce qui touche à ses compétences, deux libellés au plus par raison", () => {
    const reasons = inspirationReasons(item("q", { themes: ["Eau"], my_skills: ["Animation", "Cartographie", "Compta"], resources: [] }));
    expect(reasons).toEqual([
      { reason: "my_skills", labels: ["Animation", "Cartographie"] },
      { reason: "themes", labels: ["Eau"] },
    ]);
  });

  it("mène à la page de la quête ou de la guilde", () => {
    expect(inspirationHref({ kind: "quest", id: "q1" })).toBe("/quests/q1");
    expect(inspirationHref({ kind: "guild", id: "g1" })).toBe("/guilds/g1");
  });
});
