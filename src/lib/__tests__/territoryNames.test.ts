import { describe, expect, it } from "vitest";
import { localizeTerritories, territoryName } from "@/lib/territoryName";
import { ilikeExact, isOfficialCode, placementFromOsm, type OsmPlace } from "@/lib/territoryPlacement";

describe("territoryName", () => {
  const wallonie = { name: "Wallonie", name_i18n: { fr: "Wallonie", en: "Wallonia" } };
  it("montre la traduction de la langue de l'interface", () => {
    expect(territoryName(wallonie, "en-GB")).toBe("Wallonia");
    expect(territoryName(wallonie, "fr")).toBe("Wallonie");
  });
  it("revient au nom de référence sans traduction", () => {
    expect(territoryName({ name: "Joigny", name_i18n: {} }, "en")).toBe("Joigny");
    expect(territoryName({ name: " Jovinien ", name_i18n: { en: " " } }, "en")).toBe("Jovinien");
    expect(territoryName({ name: "Gesves" }, "en")).toBe("Gesves");
    expect(territoryName(null, "fr")).toBe("");
  });
  it("trie dans la langue affichée et garde le nom de référence", () => {
    const rows = localizeTerritories([
      { id: "1", name: "België", name_i18n: { fr: "Belgique", en: "Belgium" } },
      { id: "2", name: "Allemagne" },
    ], "fr");
    expect(rows.map((r) => r.name)).toEqual(["Allemagne", "Belgique"]);
    expect(rows[1].reference_name).toBe("België");
  });
});

const joigny: OsmPlace = {
  addresstype: "town", name: "Joigny",
  address: { town: "Joigny", "ISO3166-2-lvl6": "FR-89", "ISO3166-2-lvl4": "FR-BFC", country_code: "fr" },
  namedetails: { name: "Joigny" },
  extratags: { "ref:INSEE": "89206" },
};

describe("placementFromOsm", () => {
  it("range une commune sous son département, sa région puis son pays", () => {
    const p = placementFromOsm(joigny);
    expect(p).toMatchObject({ level: "TOWN", name: "Joigny", officialCode: "FR:89206", parentCodes: ["FR-89", "FR-BFC", "FR"] });
  });
  it("donne son code ISO à une région et la range sous son pays", () => {
    const p = placementFromOsm({
      addresstype: "state", name: "Wallonie",
      address: { state: "Wallonie", "ISO3166-2-lvl4": "BE-WAL", country_code: "be" },
      namedetails: { name: "Wallonie - Wallonien", "name:fr": "Wallonie", "name:en": "Wallonia" },
    });
    expect(p).toMatchObject({ level: "REGION", officialCode: "BE-WAL", parentCodes: ["BE"], names: { fr: "Wallonie", en: "Wallonia" } });
  });
  it("donne son code ISO à un département et le range sous sa région", () => {
    const p = placementFromOsm({ addresstype: "county", address: { "ISO3166-2-lvl6": "FR-23", "ISO3166-2-lvl4": "FR-NAQ", country_code: "fr" }, namedetails: { name: "Creuse" } });
    expect(p).toMatchObject({ level: "PROVINCE", name: "Creuse", officialCode: "FR-23", parentCodes: ["FR-NAQ", "FR"] });
  });
  it("reconnaît une région rendue comme limite administrative ou comté", () => {
    const guadeloupe = placementFromOsm({
      addresstype: "administrative", place_rank: 12, name: "Guadeloupe",
      address: { "ISO3166-2-lvl6": "FR-971", "ISO3166-2-lvl4": "FR-971", "ISO3166-2-lvl3": "FR-971", country_code: "fr" },
      extratags: { "ref:INSEE": "971" },
    });
    expect(guadeloupe).toMatchObject({ level: "REGION", officialCode: "FR-971", parentCodes: ["FR"] });
    const bruxelles = placementFromOsm({ addresstype: "county", place_rank: 12, address: { "ISO3166-2-lvl4": "BE-BRU", country_code: "be" } });
    expect(bruxelles).toMatchObject({ level: "REGION", officialCode: "BE-BRU", parentCodes: ["BE"] });
  });
  it("range un comté cérémoniel sous sa région sans lui prendre son code", () => {
    const devon = placementFromOsm({ addresstype: "ceremonial", place_rank: 25, name: "Devon", address: { "ISO3166-2-lvl4": "GB-ENG", country_code: "gb" } });
    expect(devon).toMatchObject({ level: "PROVINCE", officialCode: null, parentCodes: ["GB-ENG", "GB"] });
  });
  it("traite une limite administrative fine comme une commune", () => {
    const p = placementFromOsm({ addresstype: "administrative", place_rank: 16, address: { "ISO3166-2-lvl6": "FR-89", "ISO3166-2-lvl4": "FR-BFC", country_code: "fr" }, extratags: { "ref:INSEE": "89206" } });
    expect(p).toMatchObject({ level: "TOWN", officialCode: "FR:89206", parentCodes: ["FR-89", "FR-BFC", "FR"] });
  });
  it("donne le code ISO d'un pays", () => {
    expect(placementFromOsm({ addresstype: "country", address: { country_code: "ch" }, namedetails: { name: "Schweiz/Suisse/Svizzera/Svizra" } }).officialCode).toBe("CH");
  });
  it("ne donne pas de code si la personne choisit un autre niveau", () => {
    const p = placementFromOsm(joigny, "REGION");
    expect(p.officialCode).toBeNull();
    expect(p.level).toBe("REGION");
  });
  it("ignore les codes mal formés", () => {
    const p = placementFromOsm({ addresstype: "village", address: { "ISO3166-2-lvl4": "n/a", country_code: "xx1" }, extratags: { "ref:INSEE": "89 206" } });
    expect(p.parentCodes).toEqual([]);
    expect(p.officialCode).toBeNull();
  });
});

describe("codes et recherche", () => {
  it("reconnaît les formats de code officiel", () => {
    for (const c of ["FR", "FR-BFC", "FR-89", "BE-WNA", "FR:89206", "BE:92094"]) expect(isOfficialCode(c)).toBe(true);
    for (const c of ["fr", "FRA", "FR-", "FR:", "France", null]) expect(isOfficialCode(c)).toBe(false);
  });
  it("échappe les jokers d'une recherche par nom", () => {
    expect(ilikeExact("50%_off\\")).toBe("50\\%\\_off\\\\");
  });
});
