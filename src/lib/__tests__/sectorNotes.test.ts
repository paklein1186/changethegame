import { describe, expect, it } from "vitest";
import { sectorNoteText } from "@/lib/sectorNotes";

describe("sectorNoteText", () => {
  it("reads the interface language, then the original sentence", () => {
    const note = { description: "Je diagnostique un territoire.", description_i18n: { fr: "Je diagnostique un territoire.", en: "I diagnose a territory." } };
    expect(sectorNoteText(note, "en-GB")).toBe("I diagnose a territory.");
    expect(sectorNoteText(note, "fr")).toBe("Je diagnostique un territoire.");
    expect(sectorNoteText({ description: " Seule phrase ", description_i18n: {} }, "en")).toBe("Seule phrase");
  });
});
