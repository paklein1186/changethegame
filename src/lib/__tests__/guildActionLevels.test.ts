import { describe, expect, it } from "vitest";
import { guildActionMinLevel } from "@/lib/guildActionLevels";

// Même règle que guild_action_min_level (supabase/tests/guild_action_levels_rls.sql).
describe("niveaux pour voter et proposer", () => {
  it("sans réglage : voter 2, proposer 3", () => {
    for (const features of [null, undefined, {}, "x"]) {
      expect(guildActionMinLevel(features, "vote")).toBe(2);
      expect(guildActionMinLevel(features, "propose")).toBe(3);
    }
  });
  it("garde le choix enregistré avant les niveaux, sans toucher au vote", () => {
    expect(guildActionMinLevel({ decisionProposerRole: "ADMIN" }, "propose")).toBe(5);
    expect(guildActionMinLevel({ decisionProposerRole: "MEMBER" }, "propose")).toBe(2);
    expect(guildActionMinLevel({ decisionProposerRole: "ADMIN" }, "vote")).toBe(2);
  });
  it("le niveau choisi l'emporte, une valeur inconnue est ignorée", () => {
    expect(guildActionMinLevel({ decisionProposerRole: "ADMIN", decisionMinLevel: "3" }, "propose")).toBe(3);
    expect(guildActionMinLevel({ voteMinLevel: 5 }, "vote")).toBe(5);
    expect(guildActionMinLevel({ voteMinLevel: "1", decisionMinLevel: "9" }, "vote")).toBe(2);
    expect(guildActionMinLevel({ decisionMinLevel: "9" }, "propose")).toBe(3);
  });
});
