// Traductions des capacités (« Ce que je peux offrir ») : libellé d'origine + {fr, en}.
// Une capacité se reconnaît par n'importe lequel de ses libellés, pour ne pas la recréer dans l'autre langue.

export const CAP_LANGS = ["fr", "en"] as const;
export type CapLang = (typeof CAP_LANGS)[number];
export type I18n = Partial<Record<CapLang, string>>;

const clean = (v: unknown, n: number): string => {
  if (typeof v !== "string") return "";
  const s = v.replace(/\s+/g, " ").trim();
  return s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s;
};

/** Traductions proposées par le modèle (`label_fr`, `label_en`…), nettoyées ; les langues vides sont omises. */
export function i18nFrom(raw: Record<string, unknown>, field: "label" | "description", max: number): I18n {
  const out: I18n = {};
  for (const lang of CAP_LANGS) {
    const v = clean(raw[`${field}_${lang}`], max);
    if (v) out[lang] = v;
  }
  return out;
}

/** Ajoute les langues manquantes sans toucher à celles déjà écrites. */
export function fillMissing(current: unknown, proposed: I18n): I18n {
  const base: I18n = current && typeof current === "object" && !Array.isArray(current) ? { ...(current as I18n) } : {};
  for (const lang of CAP_LANGS) if (!base[lang] && proposed[lang]) base[lang] = proposed[lang];
  return base;
}

export const missingLangs = (i18n: unknown): CapLang[] =>
  CAP_LANGS.filter((l) => !(i18n && typeof i18n === "object" && typeof (i18n as I18n)[l] === "string" && (i18n as I18n)[l]));

/** Tous les libellés d'une capacité, en minuscules : l'original et ses traductions. */
export function capabilityKeys(label: unknown, i18n: unknown): string[] {
  const keys = new Set<string>();
  const add = (v: unknown) => { const s = clean(v, 200).toLowerCase(); if (s) keys.add(s); };
  add(label);
  if (i18n && typeof i18n === "object") for (const lang of CAP_LANGS) add((i18n as I18n)[lang]);
  return [...keys];
}
