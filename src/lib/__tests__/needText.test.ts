import { describe, expect, it } from "vitest";
import { isTranslated, translated, translatedOrNull } from "@/lib/needText";

describe("besoins dans la langue de l'interface", () => {
  const i18n = { fr: "Experts en biomimétisme", en: "Biomimicry experts" };
  it("montre la traduction de la langue de l'interface, l'original sinon", () => {
    expect(translated("Experten für Biomimicry", i18n, "fr-FR")).toBe("Experts en biomimétisme");
    expect(translated("Experten für Biomimicry", i18n, "en")).toBe("Biomimicry experts");
    expect(translated("Experten für Biomimicry", i18n, "de")).toBe("Experten für Biomimicry");
    expect(translated("Experten für Biomimicry", {}, "fr")).toBe("Experten für Biomimicry");
    expect(translatedOrNull(null, {}, "fr")).toBeNull();
  });
  it("sait si le texte montré est une traduction", () => {
    expect(isTranslated("Experten für Biomimicry", i18n, "fr")).toBe(true);
    expect(isTranslated("Biomimicry experts", i18n, "en")).toBe(false);
  });
});
