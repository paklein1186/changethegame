import { describe, expect, it } from "vitest";
import { ENTITY_SPECS, ENTITY_TYPES, entityColumns, entityPath, pickPatch, valueProblem } from "../entityProfiles";

describe("MCP entity profiles", () => {
  it("never lets an assistant touch balances, visibility, members or a territory's name", () => {
    const forbidden = /balance|value_factor|verified|visibility|featured|contact_user|join_policy|is_deleted|is_published|price|role|official_code/;
    for (const type of ENTITY_TYPES) {
      for (const field of ENTITY_SPECS[type].fields) expect(field).not.toMatch(forbidden);
    }
    expect(ENTITY_SPECS.territory.fields).not.toContain("name");
  });

  it("keeps public profile fields and explains every refusal", () => {
    const { patch, rejected } = pickPatch("organisation", {
      description: "  Coopérative de recherche  ",
      website_url: "",
      coins_balance: "1000",
      name: "",
    });
    expect(patch).toEqual({ description: "Coopérative de recherche", website_url: null });
    expect(rejected).toHaveLength(2);
    expect(rejected[0]).toMatch(/coins_balance: not editable/);
    expect(rejected[1]).toMatch(/name: cannot be empty/);
  });

  it("refuses placeholder text and generated images", () => {
    expect(valueProblem("description", "Fiche en cours de complétion")).toMatch(/placeholder/);
    expect(valueProblem("logo_url", "https://api.dicebear.com/7.x/shapes/svg?seed=x")).toMatch(/generated image/);
    expect(valueProblem("logo_url", "http://example.org/logo.png")).toMatch(/https/);
    expect(valueProblem("logo_url", "https://example.org/logo.png")).toBeNull();
  });

  it("reads the columns a profile needs, with the link to its page", () => {
    expect(entityColumns("need")).toContain("quest_id");
    // Jamais `*` ni l'e-mail : une colonne fermée fait refuser toute la lecture du profil.
    expect(entityColumns("profile").split(", ")).not.toContain("email");
    expect(entityColumns("profile")).not.toContain("*");
    expect(entityPath("need", { id: "n", quest_id: "q" })).toBe("https://changethegame.xyz/quests/q?tab=work");
    expect(entityPath("profile", { user_id: "u" })).toBe("https://changethegame.xyz/users/u");
  });
});
