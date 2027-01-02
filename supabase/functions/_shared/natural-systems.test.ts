import { describe, expect, it } from "vitest";
import { articleUrl, candidatesFromOsm, chooseArticles, classify, detected, overpassQuery, shortIntro, type WikidataEntity } from "./natural-systems";

const el = (wikidata: string, tags: Record<string, string>) => ({ tags: { wikidata, ...tags } });
const entity = (fr: string | null, langs = 1, extra: Partial<WikidataEntity> = {}): WikidataEntity => ({
  labels: { fr: { value: fr ?? "x" } },
  sitelinks: { ...(fr ? { frwiki: { title: fr } } : {}), ...Object.fromEntries(Array.from({ length: langs - 1 }, (_, i) => [`l${i}wiki`, { title: "x" }])) },
  ...extra,
});

describe("systèmes naturels d'une localité", () => {
  it("reconnaît la nature et écarte le bâti, les bassins et le patrimoine", () => {
    expect(classify({ waterway: "river" })).toBe("river_watershed");
    expect(classify({ natural: "wood", boundary: "protected_area" })).toBe("forest_woodland");
    expect(classify({ natural: "wetland" })).toBe("wetland_peatland");
    expect(classify({ natural: "water", water: "basin" })).toBeNull();
    expect(classify({ boundary: "protected_area", protect_class: "22" })).toBeNull();
    expect(classify({ natural: "peak", historic: "castle" })).toBeNull();
    expect(classify({ waterway: "canal" })).toBeNull();
  });

  it("garde une entrée par identité, avec le type le plus précis", () => {
    expect(candidatesFromOsm([el("Q1", { boundary: "protected_area" }), el("Q1", { natural: "wood" }), el("pas-un-id", { waterway: "river" }), {}]))
      .toEqual([{ wikidataId: "Q1", systemType: "forest_woodland" }]);
  });

  it("classe par notoriété, écarte parcs urbains et fiches sans article, varie les types", () => {
    const river = (id: string) => ({ wikidataId: id, systemType: "coastline_estuary" as const });
    const list = [river("Q1"), river("Q2"), river("Q3"), { wikidataId: "Q4", systemType: "other" as const }, { wikidataId: "Q5", systemType: "other" as const }, { wikidataId: "Q7", systemType: "river_watershed" as const }];
    const chosen = chooseArticles(list, {
      Q1: entity("Plage 1", 2), Q2: entity("Plage 2", 5), Q3: entity("Plage 3", 4), Q4: entity(null, 9), Q7: entity("aa (rivière)", 1, { labels: {} }),
      Q5: entity("Square", 9, { claims: { P31: [{ mainsnak: { datavalue: { value: { id: "Q22698" } } } }] } }),
    });
    expect(chosen.map((a) => a.name)).toEqual(["Plage 2", "Plage 3", "Aa"]);
  });

  it("n'enregistre rien sans présentation", () => {
    const articles = chooseArticles([{ wikidataId: "Q7", systemType: "river_watershed" }], { Q7: entity("Aa (fleuve)") });
    expect(detected(articles, {})).toEqual([]);
    expect(detected(articles, { "fr:Aa (fleuve)": "L'Aa est un fleuve." })[0]).toMatchObject({ source_url: "https://fr.wikipedia.org/wiki/Aa_(fleuve)", picture_url: null });
  });

  it("coupe une longue présentation à la fin d'une phrase", () => {
    const text = `${"Phrase assez longue pour compter. ".repeat(30)}`;
    expect(shortIntro(text).length).toBeLessThanOrEqual(600);
    expect(shortIntro(text).endsWith(".")).toBe(true);
    expect(shortIntro("La Meuse ( ) coule.")).toBe("La Meuse coule.");
    expect(articleUrl("fr", "Lac d'Annecy")).toBe("https://fr.wikipedia.org/wiki/Lac_d'Annecy");
    expect(overpassQuery(50, 4)).toContain("around:5000,50,4");
  });
});
