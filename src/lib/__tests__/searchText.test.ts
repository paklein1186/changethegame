import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SEARCH_OR_MAX_LENGTH, foldSearch, matchesSearch, searchOr, searchOrWithin, searchPattern } from "../searchText";

// Équivalent JavaScript de l'opérateur imatch (~* de PostgreSQL) pour ces motifs simples.
const imatch = (text: string, term: string) => new RegExp(searchPattern(term), "i").test(text);

describe("recherche sans casse ni accents", () => {
  it("replie casse, accents et ligatures", () => {
    expect(foldSearch("Ÿvoir — Liège, CŒUR, Straße, Łódź")).toBe("yvoir — liege, coeur, strasse, lodz");
  });

  it("trouve dans une liste chargée", () => {
    expect(matchesSearch("Ÿvoir", "y")).toBe(true);
    expect(matchesSearch("Liège", "LIEGE")).toBe(true);
    expect(matchesSearch("liege", "Liège")).toBe(true);
    expect(matchesSearch("Cœur d'Ardenne", "coeur")).toBe(true);
    expect(matchesSearch(null, "x")).toBe(false);
    expect(matchesSearch(undefined, "")).toBe(false);
    expect(matchesSearch("", "")).toBe(true);
  });

  it("construit un motif pour la base", () => {
    expect(imatch("Ÿvoir", "y")).toBe(true);
    expect(imatch("Liège", "liege")).toBe(true);
    expect(imatch("LIÈGE", "Liège")).toBe(true);
    expect(imatch("Cœur d'Ardenne", "coeur d ardenne")).toBe(true);
    expect(imatch("Cœur d'Ardenne", "cœur")).toBe(true);
    expect(imatch("Saint-Gilles", "saint gilles")).toBe(true);
    expect(imatch("Straße", "strasse")).toBe(true);
    expect(imatch("Namur", "liege")).toBe(false);
    expect(imatch("prix 3.5", "3.5")).toBe(true);
    expect(imatch("prix 345", "3.5")).toBe(false); // le point n'est pas un joker
  });

  it("neutralise ce qui casserait la requête", () => {
    const p = searchPattern('a"b\\c[d]^e%f*g');
    expect(p).not.toMatch(/["\\%*]/);
    expect(searchOr(["name", "description"], "ecole, (test)")).toBe(
      `name.imatch."${searchPattern("ecole, (test)")}",description.imatch."${searchPattern("ecole, (test)")}"`,
    );
  });

  it("garde des requêtes courtes, même avec des accents (« gouvernance » dans neuf colonnes échouait)", () => {
    const columns = ["title", "title_i18n->>fr", "title_i18n->>en", "summary", "summary_i18n->>fr", "summary_i18n->>en",
      "description", "description_i18n->>fr", "description_i18n->>en"];
    expect(encodeURIComponent(searchOr(columns, "gouvernance")).length).toBeLessThan(SEARCH_OR_MAX_LENGTH);
    const long = searchOrWithin(columns, "gouvernance partagée des communs et économie circulaire");
    expect(encodeURIComponent(long).length).toBeLessThanOrEqual(SEARCH_OR_MAX_LENGTH);
    expect(long.startsWith("title.imatch.")).toBe(true);
    expect(searchOrWithin(columns, "gouvernance")).toBe(searchOr(columns, "gouvernance"));
  });

  it("la copie des fonctions serveur est identique", () => {
    const here = fs.readFileSync(path.resolve(__dirname, "../searchText.ts"), "utf8");
    const shared = fs.readFileSync(path.resolve(__dirname, "../../../supabase/functions/_shared/search-text.ts"), "utf8");
    expect(shared).toBe(here);
  });
});
