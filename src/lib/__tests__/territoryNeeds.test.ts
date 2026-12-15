import { describe, expect, it } from "vitest";
import {
  missionBudgetLabel, needAnchor, needHelpLink, needSignupLink, normalizeTerritoryNeeds, territoryNeedLink, territoryNeedsArgs,
} from "@/lib/territoryNeeds";

describe("territoryNeeds", () => {
  it("normalise la réponse de territory_needs, même vide ou incomplète", () => {
    expect(normalizeTerritoryNeeds(null)).toEqual({ total: 0, needs: [], categories: [], areas: [] });
    const r = normalizeTerritoryNeeds({
      total: 3,
      needs: [{ id: "n1", title: "Un local", category: "place", quest_id: "q1", quest_title: "Q", mission_budget_min: "200", created_at: "2026-12-01" }],
      categories: [{ category: "place", count: "2" }],
      areas: [{ id: "a1", name: "Joigny", count: 1 }],
    });
    expect(r.total).toBe(3);
    expect(r.needs[0]).toMatchObject({ category: "PLACE", mission_budget_min: 200, mission_budget_max: null, guild_name: null, territory_id: null });
    expect(r.categories).toEqual([{ category: "PLACE", count: 2 }]);
    expect(r.areas[0]).toMatchObject({ id: "a1", name_i18n: null, count: 1 });
  });

  it("un besoin sans catégorie est « général »", () => {
    const r = normalizeTerritoryNeeds({ needs: [{ id: "n", title: "x", quest_id: "q", quest_title: "Q", category: null }] });
    expect(r.needs[0].category).toBe("GENERAL");
    expect(r.total).toBe(1);
  });

  it("mène à la page de la quête, à l'endroit du besoin", () => {
    expect(needAnchor("n1")).toBe("need-n1");
    expect(territoryNeedLink({ id: "n1", quest_id: "q1" })).toBe("/quests/q1#need-n1");
  });

  it("sans compte, passe par l'inscription et revient à l'endroit du besoin", () => {
    const href = needSignupLink({ id: "n1", quest_id: "q1" });
    expect(href).toBe("/signup?redirect=%2Fquests%2Fq1%23need-n1");
    expect(new URLSearchParams(href.split("?")[1]).get("redirect")).toBe("/quests/q1#need-n1");
    expect(needHelpLink({ id: "n1", quest_id: "q1" }, false)).toBe(href);
    expect(needHelpLink({ id: "n1", quest_id: "q1" }, true)).toBe("/quests/q1#need-n1");
  });

  it("n'envoie que les filtres choisis", () => {
    expect(territoryNeedsArgs("t1")).toEqual({ p_territory_id: "t1", p_limit: 20, p_offset: 0 });
    expect(territoryNeedsArgs("t1", { category: "all", within: "all" }, 3)).toEqual({ p_territory_id: "t1", p_limit: 3, p_offset: 0 });
    expect(territoryNeedsArgs("t1", { category: "SKILLS", within: "c2" }, 20, 40))
      .toEqual({ p_territory_id: "t1", p_limit: 20, p_offset: 40, p_category: "SKILLS", p_within: "c2" });
  });

  it("montre le budget de mission comme la page de la quête, rien sans budget", () => {
    expect(missionBudgetLabel(null, null)).toBeNull();
    expect(missionBudgetLabel(0, 0)).toBeNull();
    expect(missionBudgetLabel(500, 1000, "en")).toEqual({ kind: "range", text: "500 € – 1,000 €" });
    expect(missionBudgetLabel(null, 800, "en")).toEqual({ kind: "single", text: "800 €" });
    expect(missionBudgetLabel(300, 300, "en")).toEqual({ kind: "single", text: "300 €" });
  });
});
