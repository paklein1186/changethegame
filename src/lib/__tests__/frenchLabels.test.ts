import { describe, expect, it } from "vitest";
import i18n from "@/i18n/config";
import { getLabel } from "@/lib/personaLabels";
import { euros } from "@/lib/euros";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";

describe("intitulés en français sans surcouche", () => {
  it("les intitulés par persona suivent la langue de l'écran", async () => {
    await i18n.changeLanguage("fr");
    expect(getLabel("nav.explore", "CREATIVE")).toBe("Flâner");
    expect(getLabel("company.label", "IMPACT")).toBe("Organisations");
    await i18n.changeLanguage("en");
    expect(getLabel("company.label", "IMPACT")).toBe("Traditional Organizations");
    await i18n.changeLanguage("fr");
  });

  it("chaque intitulé existe dans les deux langues, pour les quatre modes", () => {
    const keys = Object.keys(fr.personaLabel);
    expect(keys.length).toBeGreaterThan(30);
    expect(Object.keys(en.personaLabel).sort()).toEqual(keys.sort());
    for (const k of keys) {
      for (const m of ["IMPACT", "CREATIVE", "HYBRID", "DEFAULT"]) {
        expect((fr.personaLabel as Record<string, Record<string, string>>)[k][m], `${k}.${m}`).toBeTruthy();
      }
    }
  });

  it("les euros s'écrivent à la française", () => {
    expect(euros(12, "fr").replace(/\s/g, " ")).toBe("12 €");
    expect(euros(12.5, "fr").replace(/\s/g, " ")).toBe("12,50 €");
    expect(euros(12, "en")).toBe("€12");
  });
});
