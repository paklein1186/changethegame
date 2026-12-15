import { describe, expect, it } from "vitest";
import {
  METHODOLOGY_RELATIONS, entityMethodologyBlock, entityMethodologyIds, methodologyRelations, rankEntityMethodologies,
} from "@/lib/entityMethodologies";
import { methodologyCatalogMention, methodologyErrorKey } from "@/lib/methodologies";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";

/* Catalogue d'une guilde (AGORA 2030, demande de PA du 2026-12-15) : `catalog_guild_id`, distinct de l'éditrice. */
const m = (id: string, updated_at: string | null = null) => ({ methodology_id: id, slug: id, title: id, summary: null as string | null, updated_at });
const AGORA = "84759ac1-aec5-4dbd-a9f9-be5ec1e225a4";

describe("catalogue d'une guilde", () => {
  it("les groupes : le catalogue d'abord", () => {
    expect(METHODOLOGY_RELATIONS).toEqual(["catalog", "published", "uses", "members"]);
  });

  it("une guilde qui ne fait que référencer des fiches a des méthodologies (donc son onglet)", () => {
    const onlyCatalog = { catalog: ["a", "b"].map((id) => m(id)), published: [], uses: [], members: [] } as any;
    expect(entityMethodologyIds(onlyCatalog).size).toBe(2);
    expect(entityMethodologyIds({ catalog: [], published: [], uses: [], members: [] } as any).size).toBe(0);
  });

  it("le bloc montre le catalogue en premier, sans doublon avec les autres groupes", () => {
    const data = {
      catalog: ["a", "b", "c"].map((id) => m(id)),
      published: ["c", "d"].map((id) => m(id)),
      uses: [{ ...m("e"), note: null }],
      members: [{ ...m("a"), people: [] }],
    } as any;
    const block = entityMethodologyBlock(data, 4);
    expect(block.catalog.map((x) => x.methodology_id)).toEqual(["a", "b", "c"]);
    expect(block.published.map((x) => x.methodology_id)).toEqual(["d"]);
    expect(block.uses).toEqual([]);
    expect(block.members).toEqual([]);
    expect(block.total).toBe(5);
    // Une fiche à la fois référencée et éditée (ou pratiquée) par la guilde reste au catalogue.
    expect(methodologyRelations(data).get("c")).toBe("catalog");
    expect(methodologyRelations(data).get("a")).toBe("catalog");
  });

  it("l'aperçu de la guilde classe aussi les fiches du catalogue parmi les plus actives", () => {
    const data = {
      catalog: [m("a", "2026-12-14"), m("b", "2026-12-14"), m("c", "2026-12-14")],
      published: [m("d", "2026-12-01")],
      uses: [],
      members: [],
    } as any;
    const activity = new Map([
      ["b", { practitioners: 4, structures: 1 }],
      ["d", { practitioners: 1, structures: 0 }],
    ]);
    const ranked = rankEntityMethodologies(data, activity);
    expect(ranked).toEqual(["b", "d", "a", "c"]);
    const block = entityMethodologyBlock(data, 2, ranked);
    expect(block.catalog.map((x) => x.methodology_id)).toEqual(["b"]);
    expect(block.published.map((x) => x.methodology_id)).toEqual(["d"]);
    expect(block.total).toBe(4);
  });

  it("une organisation n'a pas de catalogue : rien ne change pour elle", () => {
    const company = { catalog: [], published: [m("x")], uses: [], members: [] } as any;
    expect(entityMethodologyBlock(company).catalog).toEqual([]);
    expect(entityMethodologyBlock(company).published.map((x) => x.methodology_id)).toEqual(["x"]);
  });
});

describe("mention « Référencée par » sur la fiche", () => {
  it("nomme la guilde du catalogue et ouvre son onglet Méthodologies, l'éditrice restant à part", () => {
    expect(methodologyCatalogMention({
      catalogGuild: { id: AGORA, name: "AGORA 2030" },
      publisher: { type: "COMPANY", id: "0b6f1a2c-3d4e-4f50-8a9b-0c1d2e3f4a5b" },
    })).toEqual({ name: "AGORA 2030", href: `/guilds/${AGORA}?tab=methodologies` });
    expect(methodologyCatalogMention({ catalogGuild: { id: AGORA, name: "AGORA 2030" }, publisher: null }))
      .toEqual({ name: "AGORA 2030", href: `/guilds/${AGORA}?tab=methodologies` });
  });

  it("rien quand il n'y a pas de catalogue, que la guilde ne se lit pas, ou qu'elle est aussi l'éditrice", () => {
    expect(methodologyCatalogMention({ catalogGuild: null, publisher: null })).toBeNull();
    expect(methodologyCatalogMention({ catalogGuild: { id: AGORA, name: " " }, publisher: null })).toBeNull();
    expect(methodologyCatalogMention({ catalogGuild: { id: AGORA, name: "AGORA 2030" }, publisher: { type: "GUILD", id: AGORA } })).toBeNull();
  });

  it("textes et erreurs traduits en français et en anglais", () => {
    for (const dict of [fr, en] as any[]) {
      expect(dict.methodologies.referencedBy).toContain("{{name}}");
      expect(dict.methodologies.entityBlock.catalog).toBeTruthy();
      expect(dict.methodologies.guildTab.relations.catalog).toBeTruthy();
      for (const code of ["methodology_catalog_forbidden", "methodology_catalog_taken", "methodology_catalog_guild_invalid"]) {
        expect(dict.methodologies.errors[code]).toBeTruthy();
      }
    }
    expect(methodologyErrorKey("methodology_catalog_taken")).toBe("methodologies.errors.methodology_catalog_taken");
  });
});
