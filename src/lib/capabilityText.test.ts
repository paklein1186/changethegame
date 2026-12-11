import { describe, expect, it } from "vitest";
import { capabilityDescription, capabilityLabel, groupCapabilities } from "./capabilityText";

const gov = { id: "a", label: "Collaborative governance design", label_i18n: { fr: "Conception de gouvernance collaborative", en: "Collaborative governance design" }, status: "confirmed", confidence: 0.9 };
const govFr = { id: "b", label: "Conception de gouvernance collaborative", label_i18n: { fr: "Conception de gouvernance collaborative", en: "Collaborative governance design" }, status: "confirmed", confidence: 0.7 };
const erasmus = { id: "c", label: "Montage de dossiers Erasmus+", label_i18n: {}, status: "inferred", confidence: 0.9 };

describe("capabilityText", () => {
  it("montre la langue de l'interface, sinon l'original", () => {
    expect(capabilityLabel(gov, "fr-FR")).toBe("Conception de gouvernance collaborative");
    expect(capabilityLabel(gov, "en")).toBe("Collaborative governance design");
    expect(capabilityLabel(erasmus, "en")).toBe("Montage de dossiers Erasmus+");
    expect(capabilityLabel({ label: "X", label_i18n: null }, undefined)).toBe("X");
    expect(capabilityDescription({ description: "Original", description_i18n: { en: " Translated " } }, "en")).toBe("Translated");
    expect(capabilityDescription({ description: null, description_i18n: {} }, "fr")).toBeNull();
  });

  it("regroupe la même compétence trouvée dans les deux langues", () => {
    const groups = groupCapabilities([govFr, gov, erasmus], "fr");
    expect(groups).toHaveLength(2);
    const g = groups.find((x) => x.ids.includes("a"))!;
    expect(g.ids.sort()).toEqual(["a", "b"]);
    expect(g.id).toBe("a"); // la plus sûre
  });

  it("une capacité confirmée l'emporte sur sa suggestion", () => {
    const suggestion = { ...govFr, id: "d", status: "inferred", confidence: 0.99 };
    const [g] = groupCapabilities([suggestion, { ...gov }], "en");
    expect(g.status).toBe("confirmed");
    expect(g.ids).toEqual(["d", "a"]);
  });
});
