import { describe, expect, it } from "vitest";
import { acceptedKinds, badgePatch, badgesByFamily, categoryOf, categoryProblems, unrankedKinds } from "@/lib/guildBadges";

describe("badges de la guilde", () => {
  it("range les badges par famille, ceux sans famille à la fin", () => {
    const groups = badgesByFamily([
      { id: "a", family: null, sort_order: 1 },
      { id: "b", family: "fonction", sort_order: 2 },
      { id: "c", family: "statut", sort_order: 5 },
      { id: "d", family: "statut", sort_order: 3 },
    ]);
    expect(groups.map((g) => [g.family, g.badges.map((b) => b.id)])).toEqual([["statut", ["d", "c"]], ["fonction", ["b"]], [null, ["a"]]]);
  });

  it("n'écrit ni texte vide ni nombre de mois sans durée en mois", () => {
    const base = { name: "  Accompagnant ", color: "#000000", family: "carte" as const, how_obtained: "  ", validated_by: null as string | null, opens: "Le bureau",
      level: 3, requires_dues: true, duration: "none" as const, duration_months: 12, requestable: true };
    expect(badgePatch(base)).toMatchObject({ name: "Accompagnant", how_obtained: null, validated_by: null, opens: "Le bureau", duration_months: null, requestable: true });
    expect(badgePatch({ ...base, duration: "months", duration_months: 0 }).duration_months).toBe(1);
    expect(badgePatch({ ...base, duration: "months", duration_months: 120 }).duration_months).toBe(60);
  });
});

describe("catégories d'appartenance", () => {
  const lieux = { name: "Lieux", color: "#0f766e", natures: ["lieu" as const] };
  const orgas = { name: "Organisations", color: "#64748b", natures: ["association" as const, "fondation" as const] };

  it("refuse un nom vide ou en double, une catégorie vide, une nature rangée deux fois", () => {
    expect(categoryProblems([lieux, orgas])).toEqual([]);
    expect(categoryProblems([lieux, { ...lieux, name: " lieux " }])).toEqual([
      { index: 1, problem: "duplicate" }, { index: 1, problem: "twice", nature: "lieu" },
    ]);
    expect(categoryProblems([{ ...orgas, name: "", natures: [] }])).toEqual([{ index: 0, problem: "name" }, { index: 0, problem: "empty" }]);
  });

  it("sans catégorie, toutes les natures sont acceptées", () => {
    expect(acceptedKinds([])).toBeNull();
    expect(acceptedKinds([orgas, lieux])).toEqual(["lieu", "association", "fondation"]);
    expect(unrankedKinds([lieux, orgas])).not.toContain("lieu");
    expect(unrankedKinds([lieux, orgas])).toContain("collectif");
  });

  it("retrouve la catégorie d'une nature", () => {
    expect(categoryOf([lieux, orgas], "fondation")?.name).toBe("Organisations");
    expect(categoryOf([lieux, orgas], "reseau")).toBeNull();
    expect(categoryOf([lieux, orgas], null)).toBeNull();
  });
});
