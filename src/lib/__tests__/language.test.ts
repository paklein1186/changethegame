import { describe, expect, it } from "vitest";
import { profileLanguageSync, uiLanguage } from "@/lib/language";

describe("langue de l'interface", () => {
  it("ramène toute langue au français ou à l'anglais", () => {
    expect(uiLanguage("fr-BE")).toBe("fr");
    expect(uiLanguage("FR")).toBe("fr");
    expect(uiLanguage("nl")).toBe("en");
    expect(uiLanguage(null)).toBe("en");
  });

  it("garde la langue de l'écran pour un compte neuf et l'enregistre", () => {
    expect(profileLanguageSync(null, "fr")).toEqual({ save: "fr" });
    expect(profileLanguageSync("", "en-GB")).toEqual({ save: "en" });
  });

  it("applique la langue choisie dans le profil", () => {
    expect(profileLanguageSync("en", "fr")).toEqual({ apply: "en" });
    expect(profileLanguageSync("fr", "fr-FR")).toBeNull();
  });
});
