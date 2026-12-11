import { uiLanguage } from "@/lib/language";

/**
 * Nom d'un territoire dans la langue de l'interface.
 * `name` est le nom de référence, dans la langue du lieu (Wallonie, Bruxelles, España…) ;
 * `name_i18n` ({ fr, en }) porte ses traductions. Sans traduction, on montre le nom de référence.
 */
export interface NamedTerritory {
  name?: string | null;
  name_i18n?: unknown;
}

export function territoryName(t: NamedTerritory | null | undefined, lng: string | null | undefined): string {
  const reference = (t?.name ?? "").trim();
  const i18n = t?.name_i18n;
  if (i18n && typeof i18n === "object" && !Array.isArray(i18n)) {
    const translated = (i18n as Record<string, unknown>)[uiLanguage(lng)];
    if (typeof translated === "string" && translated.trim()) return translated.trim();
  }
  return reference;
}

/** Remplace `name` par le nom affiché et garde le nom de référence dans `reference_name`. */
export function localizeTerritory<T extends NamedTerritory>(t: T, lng: string | null | undefined): T & { reference_name: string } {
  return { ...t, name: territoryName(t, lng), reference_name: (t.name ?? "").trim() };
}

export function localizeTerritories<T extends NamedTerritory>(rows: T[], lng: string | null | undefined) {
  return rows
    .map((t) => localizeTerritory(t, lng))
    .sort((a, b) => String(a.name).localeCompare(String(b.name), uiLanguage(lng), { sensitivity: "base" }));
}
