import { beforeAll, describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import i18n from "@/i18n/config";
import { defaultNameLabel } from "@/lib/defaultNames";
import { QUEST_TYPE_LABELS } from "@/lib/questTypes";
import { AUDIENCE_LABELS } from "@/lib/permissions";
import { HINTS } from "@/components/onboarding/ContextualHint";

describe("textes autrefois traduits par le calque", () => {
  beforeAll(async () => { await i18n.changeLanguage("fr"); });

  it("le calque qui réécrivait la page a disparu", () => {
    expect(existsSync("src/components/onboarding/FrenchTextOverlay.tsx")).toBe(false);
    expect(existsSync("src/i18n/onboardingFR.ts")).toBe(false);
  });

  it("traduit les noms par défaut stockés en base, pas ceux choisis par quelqu'un", () => {
    expect(defaultNameLabel("General")).toBe("Général");
    expect(defaultNameLabel("Home")).toBe("Accueil");
    expect(defaultNameLabel("Atelier du jeudi")).toBe("Atelier du jeudi");
  });

  it("les libellés et les bulles d'aide suivent la langue de l'écran", async () => {
    expect(QUEST_TYPE_LABELS.PROJET).toBe("Projet");
    expect(AUDIENCE_LABELS.ADMINS_ONLY).toBe("Admins uniquement");
    expect(HINTS.empty.workQuests.cta).toBe("Parcourir les quêtes");
    await i18n.changeLanguage("en");
    expect(QUEST_TYPE_LABELS.PROJET).toBe("Project");
    expect(defaultNameLabel("General")).toBe("General");
    await i18n.changeLanguage("fr");
  });
});
