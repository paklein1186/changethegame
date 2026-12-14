import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";
import {
  languageFlaggedByEdit, languageOrder, methodologyDescription, methodologyEditTexts, methodologyLanguage, methodologyReading,
  methodologySearchText, methodologySummary, methodologyText, methodologyTitle, type TranslatableMethodology,
} from "../methodologyText";
import { EMPTY_FILTERS, filterMethodologies, methodologyErrorKey, type MethodologyListItem } from "../methodologies";

const SQL = readFileSync("supabase/migrations/20270118100000_methodology_translations.sql", "utf8");
const ROLLBACK = readFileSync("supabase/rollbacks/20270118100000_methodology_translations.sql", "utf8");
const RLS_TEST = readFileSync("supabase/tests/methodologies_rls.sql", "utf8");

// Une fiche importée : écrite en anglais, traduite en français.
const imported: TranslatableMethodology = {
  title: "Flood fresco", summary: "A 3-hour workshop", description: "Steps",
  source_language: "en",
  title_i18n: { en: "Flood fresco", fr: "Fresque des inondations" },
  summary_i18n: { en: "A 3-hour workshop", fr: "Un atelier de 3 h" },
  description_i18n: { en: "Steps" },
  translation_review: [],
};

describe("méthodologies : texte dans la langue de l'interface", () => {
  it("langue de l'interface d'abord", () => {
    expect(methodologyTitle(imported, "fr-BE")).toBe("Fresque des inondations");
    expect(methodologyTitle(imported, "en")).toBe("Flood fresco");
    expect(methodologySummary(imported, "fr")).toBe("Un atelier de 3 h");
  });

  it("puis la langue d'origine, puis l'autre langue", () => {
    expect(languageOrder(imported, "fr")).toEqual(["fr", "en"]);
    expect(languageOrder({ source_language: "fr" }, "de")).toEqual(["en", "fr"]);
    // Pas de description française : l'original anglais.
    expect(methodologyText(imported, "description", "fr")).toEqual({ text: "Steps", lang: "en", toReview: false });
    // Une fiche française sans anglais, lue en anglais.
    const french: TranslatableMethodology = { title: "Atelier", source_language: "fr", title_i18n: { fr: "Atelier" } };
    expect(methodologyText(french, "title", "en")).toEqual({ text: "Atelier", lang: "fr", toReview: false });
    // L'autre langue quand la langue d'origine n'a pas ce champ.
    const otherOnly: TranslatableMethodology = { ...french, summary_i18n: { en: "Only in English" } };
    expect(methodologySummary(otherOnly, "fr")).toBe("Only in English");
  });

  it("une lecture sans traductions montre le texte de repli", () => {
    expect(methodologyText({ title: "Fresque", summary: " " }, "title", "en")).toEqual({ text: "Fresque", lang: null, toReview: false });
    expect(methodologySummary({ title: "Fresque", summary: " " }, "en")).toBeNull();
    expect(methodologyDescription({ title: "Fresque", description: "Pas à pas" }, "en")).toBe("Pas à pas");
  });

  it("signale la traduction à revoir et la langue montrée", () => {
    const stale = { ...imported, translation_review: ["fr"] };
    expect(methodologyText(stale, "title", "fr").toReview).toBe(true);
    expect(methodologyText(stale, "title", "en").toReview).toBe(false);
    expect(methodologyReading(stale, "fr")).toEqual({ shownIn: "en", toReview: true });
    expect(methodologyReading(imported, "en")).toEqual({ shownIn: null, toReview: false });
  });

  it("langue de l'interface : fr ou en", () => {
    expect(methodologyLanguage("fr-FR")).toBe("fr");
    expect(methodologyLanguage("nl")).toBe("en");
    expect(methodologyLanguage(undefined)).toBe("en");
  });
});

describe("méthodologies : modifier dans sa langue", () => {
  it("ne préremplit que les textes de la langue écrite", () => {
    expect(methodologyEditTexts(imported, "fr")).toEqual({
      lang: "fr", exists: true, title: "Fresque des inondations", summary: "Un atelier de 3 h", description: "",
    });
    const french: TranslatableMethodology = { title: "Atelier", summary: "Résumé", source_language: "fr", title_i18n: { fr: "Atelier" }, summary_i18n: { fr: "Résumé" } };
    expect(methodologyEditTexts(french, "en")).toEqual({ lang: "en", exists: false, title: "", summary: "", description: "" });
  });

  it("une fiche lue sans traductions : ses colonnes sont dans sa langue d'origine", () => {
    const legacy: TranslatableMethodology = { title: "Atelier", summary: "Résumé", source_language: "fr" };
    expect(methodologyEditTexts(legacy, "fr").title).toBe("Atelier");
    expect(methodologyEditTexts(legacy, "en").exists).toBe(false);
  });

  it("l'autre langue est signalée seulement si elle existe et si la langue écrite existait déjà", () => {
    expect(languageFlaggedByEdit(imported, "fr")).toBe("en");
    expect(languageFlaggedByEdit(imported, "en")).toBe("fr");
    const french: TranslatableMethodology = { title: "Atelier", source_language: "fr", title_i18n: { fr: "Atelier" } };
    expect(languageFlaggedByEdit(french, "fr")).toBeNull(); // pas d'anglais à signaler
    expect(languageFlaggedByEdit(french, "en")).toBeNull(); // une première traduction ne signale rien
  });
});

describe("méthodologies : recherche dans les deux langues", () => {
  it("le texte de recherche porte les deux langues sans doublon", () => {
    const text = methodologySearchText(imported);
    expect(text).toContain("Fresque des inondations");
    expect(text).toContain("Flood fresco");
    expect(text.match(/Flood fresco/g)).toHaveLength(1);
  });

  it("la liste trouve une fiche par son titre traduit", () => {
    const item: MethodologyListItem = {
      ...imported, id: "a", slug: "flood-fresco", summary: "A 3-hour workshop", cover_image_url: null, parent_id: null,
      audiences: [], topic_ids: [], facets: [], practitioners: 0, recognised: 0,
    };
    expect(filterMethodologies([item], { ...EMPTY_FILTERS, search: "inondations" })).toHaveLength(1);
    expect(filterMethodologies([item], { ...EMPTY_FILTERS, search: "flood" })).toHaveLength(1);
    expect(filterMethodologies([item], { ...EMPTY_FILTERS, search: "secheresse" })).toHaveLength(0);
  });
});

describe("méthodologies : traductions dans la base", () => {
  it("les fiches et leurs versions gardent les deux langues", () => {
    for (const col of ["source_language", "title_i18n", "summary_i18n", "description_i18n", "translation_review"]) {
      expect(SQL).toMatch(new RegExp(`ALTER TABLE public\\.methodologies\\n[\\s\\S]*ADD COLUMN IF NOT EXISTS ${col}`));
      expect(SQL).toMatch(new RegExp(`ALTER TABLE public\\.methodology_versions\\n[\\s\\S]*ADD COLUMN IF NOT EXISTS ${col}`));
    }
    expect(SQL).toContain("mm.source_language, v_title, v_summary, v_description, v_review");
  });

  it("règle de l'autre langue : modifiée, elle signale l'autre ; une première écriture, rien", () => {
    expect(SQL).toMatch(/IF v_title \? v_lang AND \(v_t IS DISTINCT FROM/);
    expect(SQL).toContain("v_review := array_remove(v_review, v_lang);");
  });

  it("l'import est réservé au serveur, et aucune règle d'écriture directe n'est ouverte", () => {
    expect(SQL).toMatch(/REVOKE ALL ON FUNCTION public\.import_methodology_card\([^)]*\)\s+FROM PUBLIC, anon, authenticated;/);
    expect(SQL).toMatch(/GRANT EXECUTE ON FUNCTION public\.import_methodology_card\([^)]*\)\s+TO service_role;/);
    expect(SQL).toMatch(/REVOKE ALL ON FUNCTION public\.methodology_apply_card_i18n\([^)]*\)\s+FROM PUBLIC, anon, authenticated;/);
    expect(SQL).not.toMatch(/CREATE POLICY/);
    expect(SQL).not.toMatch(/GRANT EXECUTE ON FUNCTION public\.(import_methodology_card|methodology_apply_card_i18n)\([^)]*\)\s+TO [^;]*authenticated/);
  });

  it("les anciennes signatures sont retirées, et rétablies par le retour arrière", () => {
    for (const sig of [
      "create_methodology(text, text, text, text, text, uuid[], jsonb, text[], uuid, uuid, uuid[], text)",
      "update_methodology(uuid, integer, text, text, text, text, text, uuid[], jsonb, text[], text)",
      "create_variant(uuid, text, text)",
    ]) {
      expect(SQL).toContain(`DROP FUNCTION IF EXISTS public.${sig};`);
      expect(ROLLBACK).toContain(`GRANT EXECUTE ON FUNCTION public.${sig}`);
    }
    expect(ROLLBACK).toContain("DROP FUNCTION IF EXISTS public.import_methodology_card(");
    expect(ROLLBACK).toContain("DROP COLUMN IF EXISTS title_i18n");
  });

  it("chaque erreur nouvelle a son texte, en français et en anglais", () => {
    const codes = [...new Set(SQL.match(/'(methodology_[a-z_]+)'/g)!.map((s) => s.slice(1, -1)))];
    expect(codes).toContain("methodology_language_invalid");
    const frErrors = (fr as any).methodologies.errors as Record<string, string>;
    const enErrors = (en as any).methodologies.errors as Record<string, string>;
    for (const code of codes) {
      expect(methodologyErrorKey(`ERROR: ${code}`)).toBe(`methodologies.errors.${code}`);
      expect(frErrors[code], code).toBeTruthy();
      expect(enErrors[code], code).toBeTruthy();
    }
  });

  it("les textes de traduction existent dans les deux langues de l'interface", () => {
    for (const dict of [fr, en] as any[]) {
      const tr = dict.methodologies.translation;
      for (const lang of ["fr", "en"]) {
        expect(tr.writingIn[lang]).toBeTruthy();
        expect(tr.missingHere[lang]).toBeTruthy();
        expect(tr.otherFlagged[lang]).toBeTruthy();
        expect(tr.shownIn[lang]).toBeTruthy();
      }
      expect(tr.toReview).toBeTruthy();
      for (const l of ["fr", "en", "both"]) expect(dict.methodologies.history.editedIn[l]).toBeTruthy();
    }
  });

  it("le test SQL couvre la traduction, la règle de l'autre langue et l'import", () => {
    expect(RLS_TEST).toContain("import_methodology_card");
    expect(RLS_TEST).toContain("traduction à revoir");
  });
});
