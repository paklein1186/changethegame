import { describe, expect, it } from "vitest";
import { allActive, highlightChip, highlightExcerpt, highlightImage, normalizeHighlights } from "@/lib/territoryHighlights";

describe("highlightChip", () => {
  it("asks to claim an unclaimed page first, even when it already has activity", () => {
    expect(highlightChip({ active: false, awaiting_claim: true })).toBe("toClaim");
    expect(highlightChip({ active: true, awaiting_claim: true })).toBe("toClaim");
  });
  it("says there is no activity yet for a notable item, nothing for an active one", () => {
    expect(highlightChip({ active: false, awaiting_claim: false })).toBe("noActivity");
    expect(highlightChip({ active: false })).toBe("noActivity");
    expect(highlightChip({ active: true })).toBeNull();
  });
});

describe("highlightExcerpt", () => {
  it("keeps the first sentence on one line", () => {
    expect(highlightExcerpt("Un lieu d'apprentissage.\n\nDeuxième paragraphe.")).toBe("Un lieu d'apprentissage.");
    expect(highlightExcerpt("  Une  école\npour la transformation  ")).toBe("Une école pour la transformation");
  });
  it("cuts a long sentence at a word and marks the cut", () => {
    const long = "Une école pour la transformation des systèmes qui rassemble des praticiens du monde entier autour de méthodes partagées";
    const out = highlightExcerpt(long, 60);
    expect(out.endsWith("…")).toBe(true);
    expect(out.length).toBeLessThanOrEqual(61);
    expect(out).not.toMatch(/\s…$/);
    expect(long.startsWith(out.slice(0, -1))).toBe(true);
  });
  it("shows the text, not the markdown", () => {
    expect(highlightExcerpt("The **Praxis Hub** is a [sanctuary](https://x.y) for *care*.")).toBe("The Praxis Hub is a sanctuary for care.");
    expect(highlightExcerpt("# Titre\n- un point")).toBe("Titre un point");
    expect(highlightExcerpt("Un gras **coupé par la base")).toBe("Un gras coupé par la base");
    expect(highlightExcerpt("5 * 3 et snake_case_name")).toBe("5 * 3 et snake_case_name");
  });
  it("shows nothing for an empty or placeholder description", () => {
    expect(highlightExcerpt(null)).toBe("");
    expect(highlightExcerpt("   \n ")).toBe("");
    expect(highlightExcerpt("Fiche en cours de complétion sur Space2 : la présentation sera bientôt disponible.")).toBe("");
  });
});

describe("allActive", () => {
  it("keeps the « most active » title only when the whole section is active", () => {
    expect(allActive([{ active: true }, { active: true }])).toBe(true);
    expect(allActive([{ active: true }, { active: false }])).toBe(false);
  });
});

describe("highlightImage", () => {
  it("uses the real logo, then the cover; never a generated logo", () => {
    expect(highlightImage({ logo_url: "https://x/logo.png", banner_url: "https://x/b.jpg" })).toBe("https://x/logo.png");
    expect(highlightImage({ logo_url: "https://api.dicebear.com/7.x/shapes/svg?seed=a", banner_url: "https://x/b.jpg" })).toBe("https://x/b.jpg");
    expect(highlightImage({ logo_url: null, banner_url: null })).toBeNull();
  });
});

describe("normalizeHighlights", () => {
  it("reads an answer from before the migration as all active, without organisations", () => {
    const h = normalizeHighlights({ guilds: [{ id: "g", name: "G", logo_url: null, description: null, quests: 1, updates: 0 }], quests: [], natural_systems: [] });
    expect(h.guilds[0]).toMatchObject({ active: true, awaiting_claim: false, banner_url: null });
    expect(h.organisations).toEqual([]);
  });
  it("keeps the marks the database sends", () => {
    const h = normalizeHighlights({
      guilds: [{ id: "g", name: "u-school", logo_url: null, banner_url: null, description: "x", quests: 0, updates: 0, active: false, awaiting_claim: true }],
      organisations: [{ id: "c", name: "Org", logo_url: null, banner_url: null, description: "y", quests: 0, updates: 0, active: false, awaiting_claim: true }],
    });
    expect(h.guilds[0]).toMatchObject({ active: false, awaiting_claim: true });
    expect(h.organisations[0]).toMatchObject({ active: false, awaiting_claim: true });
    expect(h.quests).toEqual([]);
    expect(normalizeHighlights(null).natural_systems).toEqual([]);
  });
});
