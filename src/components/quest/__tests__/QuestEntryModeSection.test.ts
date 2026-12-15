import { describe, expect, it } from "vitest";
import { ENTRY_MODES, entryModeParam } from "../QuestEntryModeSection";

describe("mode d'entrée d'une quête", () => {
  it("enregistre vide pour « selon la visibilité » et le mode choisi sinon", () => {
    expect(entryModeParam("default")).toBeNull();
    expect(entryModeParam("ouvert")).toBe("ouvert");
    expect(entryModeParam("sous_validation")).toBe("sous_validation");
    expect(entryModeParam("ferme")).toBe("ferme");
  });

  it("propose exactement les modes que set_quest_entry_mode accepte", () => {
    expect(ENTRY_MODES.filter((m) => m !== "default")).toEqual(["ouvert", "sous_validation", "ferme"]);
  });
});
