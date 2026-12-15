import { describe, expect, it } from "vitest";
import i18n from "@/i18n/config";
import { reviewSummary } from "../integration/reviewSummary";

const none = { guilds: 0, companies: 0, quests: 0, needs: 0, actorPages: 0, linkedProjects: 0, linkedActors: 0 };

describe("résumé avant « Valider et créer »", () => {
  it("dit en une phrase ce qui sera créé et rattaché, sans « (s) » ni répétition", async () => {
    await i18n.changeLanguage("fr");
    const text = reviewSummary(i18n.t.bind(i18n), { ...none, guilds: 1, quests: 3, actorPages: 9, linkedProjects: 1, linkedActors: 2 });
    expect(text).toBe("En validant : création de 1 guilde, 3 quêtes et 9 fiches d'acteurs ; 1 projet déjà présent rattaché ; 2 acteurs déjà inscrits reliés.");
    expect(text).not.toMatch(/\(s\)/);
  });

  it("omet les zéros et accorde le singulier", async () => {
    await i18n.changeLanguage("fr");
    expect(reviewSummary(i18n.t.bind(i18n), { ...none, quests: 1, needs: 2 })).toBe("En validant : création de 1 quête et 2 besoins.");
    expect(reviewSummary(i18n.t.bind(i18n), none)).toBe("Rien ne sera créé.");
  });

  it("en anglais aussi", async () => {
    await i18n.changeLanguage("en");
    expect(reviewSummary(i18n.t.bind(i18n), { ...none, guilds: 1, quests: 3, linkedProjects: 1 }))
      .toBe("On validation: 1 guild and 3 quests created; 1 existing project linked.");
    await i18n.changeLanguage("fr");
  });
});
