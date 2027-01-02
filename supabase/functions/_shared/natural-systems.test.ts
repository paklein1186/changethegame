import { describe, expect, it } from "vitest";
import {
  articleUrl, classify, coreName, foundByIgn, foundByInpn, foundInOsm, foundWalloonRivers, foundWalloonSites, foundWalloonTrees, matches, mergeFound, overpassQuery, shortIntro, titleCase, titlesFor,
  type Found, type WikidataEntity,
} from "./natural-systems";

const ign = (p: Record<string, unknown>) => foundByIgn([{ properties: p, geometry: { type: "Point", coordinates: [3.4, 48] } }], 48, 3.4);
const found = (f: Partial<Found>): Found => ({ ids: ["ign:X"], name: "Bois X", systemType: "forest_woodland", kingdom: "ecosystem", rank: 4, url: "u", ...f });
const entity = (classes: string[], more: Record<string, unknown> = {}): WikidataEntity => ({
  claims: Object.fromEntries(Object.entries({ P31: classes.map((id) => ({ id })), ...more }).map(([p, vs]) => [p, [vs].flat().map((value) => ({ mainsnak: { datavalue: { value } } }))])),
}) as WikidataEntity;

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

  it("garde tout ce qui est nommé sur OpenStreetMap, avec ou sans article", () => {
    expect(foundInOsm([
      { type: "way", id: 1, tags: { name: "bois du Roi", natural: "wood" } }, { type: "node", id: 2, tags: { name: "Gros Chêne", natural: "tree", wikidata: "Q12" } }, { type: "way", id: 3, tags: { natural: "wood" } },
    ]).map((f) => [f.ids, f.name, f.kingdom])).toEqual([[["osm:way/1"], "Bois du Roi", "ecosystem"], [["wikidata:Q12", "osm:node/2"], "Gros Chêne", "plants"]]);
    expect(overpassQuery(50, 4)).toContain("around:5000,50,4");
    const thyle = foundInOsm([{ type: "way", id: 5, tags: { name: "La Thyle", waterway: "river" } }, { type: "way", id: 6, tags: { name: "Thyle", waterway: "river" } }]);
    expect(mergeFound(thyle).map((r) => [r.name, r.ids])).toEqual([["Thyle", ["osm:way/5", "osm:way/6"]]]);
  });

  it("lit forêts, arbres, marais et rivières de l'IGN, sans fossés ni simples lieux-dits", () => {
    expect(ign({ cleabs: "PAIE1", nature: "Bois", toponyme: "Forêt d'Othe", importance: "1" })[0]).toMatchObject({ ids: ["ign:PAIE1"], name: "Forêt d'Othe", systemType: "forest_woodland", rank: 1 });
    expect(ign({ cleabs: "PAIE2", nature: "Bois", toponyme: "l'Étang", importance: "5" })[0].name).toBe("L'Étang (bois)");
    expect(ign({ cleabs: "PAIE3", nature: "Arbre", toponyme: "Chêne Branché", importance: "5" })[0].kingdom).toBe("plants");
    expect(ign({ cleabs: "D1", nature: "Marais", toponyme: "les Fouilles", importance: "4" })[0]).toMatchObject({ name: "Les Fouilles (marais)", systemType: "wetland_peatland" });
    expect(ign({ cleabs: "COURDEAU1", toponyme: "l'Yonne", importance: "1" })[0]).toMatchObject({ name: "Yonne", systemType: "river_watershed" });
    expect(ign({ cleabs: "COURDEAU4", toponyme: "Fleuve la Loire" })[0].name).toBe("Loire");
    expect(ign({ cleabs: "COURDEAU5", toponyme: "Ruisseau" })).toEqual([]);
    expect(ign({ cleabs: "COURDEAU2", toponyme: "Fossé de la Plaine" })).toEqual([]);
    expect(ign({ cleabs: "COURDEAU3", toponyme: "Cours d'Eau 01 de la Commune de Joigny" })).toEqual([]);
    expect(ign({ cleabs: "P4", nature: "Sommet", toponyme: "la Justice", importance: "4" })).toEqual([]);
    expect(ign({ cleabs: "P5", nature: "Retenue", toponyme: "Bassin" })).toEqual([]);
  });

  it("remet en minuscules les noms de l'INPN", () => {
    expect(titleCase("MARAIS DES NOUES D'ABANDON")).toBe("Marais des Noues d'Abandon");
    expect(foundByInpn([{ properties: { nom_site: "FORET D'OTHE ET SES ABORDS", id_mnhn: "26" } }])[0]).toMatchObject({ ids: ["inpn:26"], name: "Forêt d'Othe et Ses Abords", systemType: "forest_woodland" });
  });

  it("ne publie ni numéro de rue ni commentaire des arbres wallons, et réunit ceux d'une rue", () => {
    const tree = (o: object) => ({ ARBRHAIE: "A", SITEAR: 4, SPFR: "Hêtre pleureur", COMMENTAIR: "Chez M. Untel", ...o });
    const trees = foundWalloonTrees([tree({ ADRESSE: "RUE DES CHENES, 12 - JAMBES" }), tree({ ADRESSE: "RUE DES CHENES, 40" }), tree({ ADRESSE: "RUE HAUTE 7" }), tree({ ADRESSE: "RUE X", ARBRHAIE: "H" }), tree({ ADRESSE: null })]);
    expect(trees.map((t) => t.name)).toEqual(["Hêtre pleureur (2 arbres), Rue des Chênes", "Hêtre pleureur, Rue Haute"]);
    expect(trees[1].ids).toEqual(["spw-arbre:rue-haute-4-hetre-pleureur"]);
    expect(JSON.stringify(trees)).not.toMatch(/Untel|12|40/);
  });

  it("réunit les tronçons d'une rivière wallonne et remet un nom de réserve à l'endroit", () => {
    expect(foundWalloonRivers([
      { NOMA: "MEUSE ", NOMB: "La", CATEG: "NA" }, { NOMA: "MEUSE", NOMB: "La", CATEG: "NA" }, { NOMA: "ERPENT", NOMB: "Ruisseau d'", CATEG: "02", NUMATLAS: "A1" },
      { NOMA: "NEUF MILLE UN -9001-", NOMB: "Ruisseau", CATEG: "02", NUMATLAS: "A2" }, { NOMA: "ANONYME", CATEG: "02" },
    ]).map((r) => [r.name, r.ids])).toEqual([["Meuse", ["spw-riviere:meuse"]], ["Ruisseau d'Erpent", ["spw-atlas:A1"]]]);
    expect(foundWalloonSites([{ NOM: "Dave (Ile de)", NUMDNF: 7 }], "rnd")[0].name).toBe("Ile de Dave");
  });

  it("réunit un même système vu par plusieurs sources, pas deux bois homonymes", () => {
    expect(coreName("Forêt domaniale d'Othe")).toBe(coreName("forêt d'Othe"));
    const merged = mergeFound([found({ ids: ["ign:1"], name: "Forêt d'Othe", rank: 1 }), found({ ids: ["wikidata:Q3"], name: "forêt d'Othe" }), found({ ids: ["ign:2"], name: "Bois d'Othe" })]);
    expect(merged.map((m) => m.ids)).toEqual([["ign:1", "wikidata:Q3"], ["ign:2"]]);
    expect(mergeFound([found({ ids: ["wikidata:Q1"] }), found({ ids: ["wikidata:Q2", "osm:way/1"] })])).toHaveLength(2);
  });

  it("n'accepte un article que pour la même nature, au même endroit", () => {
    const river = found({ name: "Yonne", systemType: "river_watershed" });
    expect(titlesFor(river)).toEqual(["Yonne (rivière)", "Yonne (fleuve)", "Yonne"]);
    expect(matches(river, entity(["Q4022"], { P17: { id: "Q142" }, P625: { latitude: 48.4, longitude: 2.9 } }), "Q142", 48, 3.4)).toBe(true);
    expect(matches(river, entity(["Q6465"]), "Q142", 48, 3.4)).toBe(false); // le département
    expect(matches(river, entity(["Q4022"], { P17: { id: "Q16" } }), "Q142", 48, 3.4)).toBe(false);
    expect(matches(found({}), entity(["Q4421"], { P625: { latitude: 43, longitude: 3.4 } }), "Q142", 48, 3.4)).toBe(false);
    expect(matches(found({}), entity(["Q4421", "Q22698"]), null, 48, 3.4)).toBe(false);
  });

  it("coupe une longue présentation à la fin d'une phrase", () => {
    const text = "Phrase assez longue pour compter. ".repeat(30);
    expect(shortIntro(text).length).toBeLessThanOrEqual(600);
    expect(shortIntro(text).endsWith(".")).toBe(true);
    expect(shortIntro("La Meuse ( ) coule.")).toBe("La Meuse coule.");
    expect(articleUrl("fr", "Lac d'Annecy")).toBe("https://fr.wikipedia.org/wiki/Lac_d'Annecy");
  });
});
