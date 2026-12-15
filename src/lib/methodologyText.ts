// Méthodologies dans la langue de l'interface (décision de PA, 2026-12-14), sur le modèle de capabilityText.ts.
// Une fiche garde sa langue d'origine (`source_language`) et ses textes par langue (`title_i18n`, `summary_i18n`,
// `description_i18n`, {fr, en}) ; `title`, `summary` et `description` sont le texte de repli écrit par la base.
// Repli : la langue de l'interface, puis la langue d'origine, puis l'autre langue.
// Migration : supabase/migrations/20270118100000_methodology_translations.sql.
// L'outil MCP search_methodologies applique le même repli, écrit dans son gestionnaire.

export type MethodologyLanguage = "fr" | "en";
export const METHODOLOGY_LANGUAGES: MethodologyLanguage[] = ["fr", "en"];
export type MethodologyField = "title" | "summary" | "description";

type I18nText = Partial<Record<string, string | null>> | null | undefined;

export interface TranslatableMethodology {
  title: string;
  summary?: string | null;
  description?: string | null;
  source_language?: string | null;
  title_i18n?: I18nText;
  summary_i18n?: I18nText;
  description_i18n?: I18nText;
  /** Langues dont le texte est en retard sur l'autre (« traduction à revoir »). */
  translation_review?: string[] | null;
}

/** "fr-BE" → "fr" ; toute autre langue → "en" (comme `uiLanguage`). */
export const methodologyLanguage = (lng: string | null | undefined): MethodologyLanguage =>
  String(lng ?? "").toLowerCase().startsWith("fr") ? "fr" : "en";

export const otherLanguage = (lng: MethodologyLanguage): MethodologyLanguage => (lng === "fr" ? "en" : "fr");

const pick = (i18n: I18nText, lang: string): string | undefined => {
  const v = i18n && typeof i18n === "object" ? i18n[lang] : undefined;
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
};

const i18nOf = (m: TranslatableMethodology, field: MethodologyField): I18nText =>
  field === "title" ? m.title_i18n : field === "summary" ? m.summary_i18n : m.description_i18n;

const baseOf = (m: TranslatableMethodology, field: MethodologyField): string | null => {
  const v = field === "title" ? m.title : field === "summary" ? m.summary : m.description;
  return typeof v === "string" && v.trim() ? v.trim() : null;
};

/** Langue d'origine de la fiche (français pour une fiche d'avant les traductions). */
export const sourceLanguage = (m: Pick<TranslatableMethodology, "source_language">): MethodologyLanguage =>
  m.source_language === "en" ? "en" : "fr";

/** Ordre de lecture : la langue de l'interface, puis la langue d'origine, puis l'autre. */
export function languageOrder(m: Pick<TranslatableMethodology, "source_language">, lng: string | null | undefined): MethodologyLanguage[] {
  const wanted = methodologyLanguage(lng);
  const source = sourceLanguage(m);
  return [...new Set([wanted, source, otherLanguage(wanted)])];
}

export interface ShownText {
  text: string | null;
  /** Langue du texte montré ; null pour le texte de repli d'une lecture qui n'a pas chargé les traductions. */
  lang: MethodologyLanguage | null;
  /** Le texte montré est dans une langue signalée « traduction à revoir ». */
  toReview: boolean;
}

/** Un champ de la fiche dans la langue de l'interface, avec sa langue et son signal. */
export function methodologyText(m: TranslatableMethodology, field: MethodologyField, lng: string | null | undefined): ShownText {
  const i18n = i18nOf(m, field);
  for (const lang of languageOrder(m, lng)) {
    const text = pick(i18n, lang);
    if (text) return { text, lang, toReview: (m.translation_review ?? []).includes(lang) };
  }
  return { text: baseOf(m, field), lang: null, toReview: false };
}

export const methodologyTitle = (m: TranslatableMethodology, lng: string | null | undefined): string =>
  methodologyText(m, "title", lng).text ?? m.title;

export const methodologySummary = (m: TranslatableMethodology, lng: string | null | undefined): string | null =>
  methodologyText(m, "summary", lng).text;

export const methodologyDescription = (m: TranslatableMethodology, lng: string | null | undefined): string | null =>
  methodologyText(m, "description", lng).text;

/**
 * Ce que la personne lit de la fiche dans sa langue : la langue montrée quand la fiche n'est pas (encore) traduite dans
 * la sienne, et si ce qu'elle lit est signalé « traduction à revoir ». Sert l'avis en tête de la page.
 */
export function methodologyReading(m: TranslatableMethodology, lng: string | null | undefined): {
  shownIn: MethodologyLanguage | null;
  toReview: boolean;
} {
  const wanted = methodologyLanguage(lng);
  const fields: MethodologyField[] = ["title", "summary", "description"];
  const shown = fields.map((f) => methodologyText(m, f, lng)).filter((s) => s.text);
  const foreign = shown.find((s) => s.lang !== null && s.lang !== wanted);
  return { shownIn: foreign?.lang ?? null, toReview: shown.some((s) => s.toReview) };
}

/**
 * Textes à préremplir quand on modifie la fiche dans la langue de son interface : seulement ceux de cette langue, jamais
 * le repli (on écrirait l'original sous l'étiquette de l'autre langue). `exists` : la fiche a déjà cette langue.
 */
export function methodologyEditTexts(m: TranslatableMethodology, lng: string | null | undefined): {
  lang: MethodologyLanguage;
  exists: boolean;
  title: string;
  summary: string;
  description: string;
} {
  const lang = methodologyLanguage(lng);
  // Une fiche lue sans ses traductions (ou d'avant elles) : ses colonnes sont dans sa langue d'origine.
  const legacy = !m.title_i18n || Object.keys(m.title_i18n).length === 0;
  const read = (field: MethodologyField) =>
    legacy ? (lang === sourceLanguage(m) ? baseOf(m, field) ?? "" : "") : pick(i18nOf(m, field), lang) ?? "";
  const title = read("title");
  return { lang, exists: title !== "", title, summary: read("summary"), description: read("description") };
}

/** Langue qui sera signalée « traduction à revoir » si l'on change le texte de `lng` (null : aucune). */
export function languageFlaggedByEdit(m: TranslatableMethodology, lng: string | null | undefined): MethodologyLanguage | null {
  const lang = methodologyLanguage(lng);
  const other = otherLanguage(lang);
  if (!methodologyEditTexts(m, lang).exists) return null; // une première traduction ne signale rien
  const hasOther = ["title_i18n", "summary_i18n", "description_i18n"]
    .some((k) => !!pick((m as unknown as Record<string, I18nText>)[k], other));
  return hasOther ? other : null;
}

/** Tout le texte de la fiche, dans toutes ses langues : pour une recherche qui trouve l'une ou l'autre. */
export function methodologySearchText(m: TranslatableMethodology): string {
  const parts: string[] = [];
  for (const field of ["title", "summary", "description"] as MethodologyField[]) {
    const base = baseOf(m, field);
    if (base) parts.push(base);
    const i18n = i18nOf(m, field);
    for (const lang of METHODOLOGY_LANGUAGES) {
      const v = pick(i18n, lang);
      if (v && v !== base) parts.push(v);
    }
  }
  return parts.join(" ");
}
