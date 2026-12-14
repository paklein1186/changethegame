import { describe, expect, it } from "vitest";
import { EMPTY_FILTERS, audienceLabel, documentTitleIsUrl, filterMethodologies, licenseToConfirm, type MethodologyListItem } from "../methodologies";

describe("fiches importées : licence, publics, liens", () => {
  it("reconnaît une licence encore à confirmer", () => {
    expect(licenseToConfirm("à confirmer avec la source (fiche AGORA)")).toBe(true);
    expect(licenseToConfirm("CC BY-SA 4.0")).toBe(false);
    expect(licenseToConfirm(null)).toBe(false);
  });

  it("traduit les publics de la grille en anglais et laisse les autres tels quels", () => {
    expect(audienceLabel("enfants", "en")).toBe("children");
    expect(audienceLabel("enfants", "fr-BE")).toBe("enfants");
    expect(audienceLabel("Élus", "en")).toBe("Élus");
  });

  it("trouve une fiche par son public dans les deux langues", () => {
    const item = { id: "1", slug: "a", title: "A", summary: null, cover_image_url: null, parent_id: null,
      audiences: ["enfants"], topic_ids: [], facets: [], practitioners: 0, recognised: 0 } as MethodologyListItem;
    expect(filterMethodologies([item], { ...EMPTY_FILTERS, audience: "children" })).toHaveLength(1);
    expect(filterMethodologies([item], { ...EMPTY_FILTERS, audience: "enfants" })).toHaveLength(1);
    expect(filterMethodologies([item], { ...EMPTY_FILTERS, audience: "teachers" })).toHaveLength(0);
  });

  it("repère un titre qui n'est que l'adresse du lien", () => {
    expect(documentTitleIsUrl("dontpanicgames.com", "https://www.dontpanicgames.com/")).toBe(true);
    expect(documentTitleIsUrl("Guide de l'animateur", "https://example.org/guide")).toBe(false);
  });
});
