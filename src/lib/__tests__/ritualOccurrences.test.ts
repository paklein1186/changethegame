import { afterAll, describe, expect, it } from "vitest";
import i18n from "@/i18n/config";
import { ritualText, splitOccurrences } from "../ritualOccurrences";

const now = Date.parse("2026-12-04T10:00:00Z");
const occ = (id: string, status: string, scheduled_at: string) => ({ id, status, scheduled_at });

describe("splitOccurrences", () => {
  it("une séance programmée passée, jamais clôturée, part aux archives comme « passée »", () => {
    const { upcoming, past } = splitOccurrences([
      occ("fevrier", "scheduled", "2026-02-18T08:30:00Z"),
      occ("demain", "scheduled", "2026-12-05T08:30:00Z"),
      occ("maintenant", "scheduled", "2026-12-04T09:30:00Z"),
      occ("oubliee", "in_progress", "2026-11-20T08:30:00Z"),
      occ("lancee", "in_progress", "2026-12-04T09:00:00Z"),
      occ("faite", "completed", "2026-11-27T08:30:00Z"),
    ], () => 50, now);
    expect(upcoming.map((o) => o.id)).toEqual(["lancee", "maintenant", "demain"]);
    expect(past.map((o) => [o.id, o.displayStatus])).toEqual([["faite", "completed"], ["oubliee", "missed"], ["fevrier", "missed"]]);
  });
});

describe("ritualText", () => {
  afterAll(() => i18n.changeLanguage("en"));
  it("affiche un texte resté celui du modèle dans la langue de l'écran, garde un texte modifié", async () => {
    await i18n.changeLanguage("fr");
    expect(ritualText("Mission Sync")).toBe("Synchronisation de mission");
    expect(ritualText("Short-term operational alignment.")).toBe("Alignement opérationnel à court terme.");
    expect(ritualText("Objective reminder")).toBe("Rappel de l'objectif");
    expect(ritualText("Notre point du lundi")).toBe("Notre point du lundi");
    await i18n.changeLanguage("en");
    expect(ritualText("Synchronisation de mission")).toBe("Mission Sync");
    expect(ritualText(null)).toBe("");
  });
});
