/**
 * Besoins dans la langue de l'interface (PA, 28/12) : chaque besoin garde son texte d'origine et reçoit ses
 * traductions {fr, en} du moteur (`title_i18n`, `description_i18n` ; `label_i18n`, `reason_i18n` pour un besoin
 * supposé). Sans traduction, on montre l'original.
 */
export type NeedI18n = Partial<Record<string, string>> | null | undefined;

const lang = (language: string | undefined) => (language ?? "fr").slice(0, 2).toLowerCase();
const pick = (i18n: NeedI18n, l: string): string | undefined => {
  const v = i18n && typeof i18n === "object" ? i18n[l] : undefined;
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
};

/** Le texte dans la langue voulue, sinon l'original. */
export const translated = (original: string, i18n: NeedI18n, language: string | undefined): string =>
  pick(i18n, lang(language)) ?? original;

export const translatedOrNull = (original: string | null | undefined, i18n: NeedI18n, language: string | undefined): string | null =>
  pick(i18n, lang(language)) ?? original ?? null;

/** Vrai quand le texte montré n'est pas l'original (pour proposer « Voir l'original »). */
export const isTranslated = (original: string, i18n: NeedI18n, language: string | undefined): boolean => {
  const v = pick(i18n, lang(language));
  return !!v && v !== original.trim();
};
