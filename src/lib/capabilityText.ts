// Compétences (« Ce que je peux offrir ») dans la langue de l'interface.
// Chaque capacité garde son libellé d'origine (`label`) et ses traductions (`label_i18n`, `description_i18n`),
// écrites par le moteur d'opportunités ; sans traduction, on montre l'original.

export type CapabilityI18n = Partial<Record<string, string>> | null | undefined;

export interface TranslatableCapability {
  id: string;
  label: string;
  description?: string | null;
  label_i18n?: CapabilityI18n;
  description_i18n?: CapabilityI18n;
  status?: string;
  confidence?: number;
}

/** "fr-FR" → "fr". Une langue sans traduction montre le libellé d'origine. */
export const capabilityLang = (language: string | undefined): string => (language ?? "fr").slice(0, 2).toLowerCase();

const pick = (i18n: CapabilityI18n, lang: string): string | undefined => {
  const v = i18n && typeof i18n === "object" ? i18n[lang] : undefined;
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
};

export const capabilityLabel = (c: Pick<TranslatableCapability, "label" | "label_i18n">, language: string | undefined): string =>
  pick(c.label_i18n, capabilityLang(language)) ?? c.label;

export const capabilityDescription = (
  c: Pick<TranslatableCapability, "description" | "description_i18n">, language: string | undefined,
): string | null => pick(c.description_i18n, capabilityLang(language)) ?? c.description ?? null;

const STATUS_RANK: Record<string, number> = { confirmed: 2, inferred: 1, dismissed: 0 };

/**
 * Regroupe les capacités qui, traduites, portent le même libellé (la même compétence trouvée en français puis en
 * anglais) : on garde la mieux établie (confirmée, puis la plus sûre) et on retient tous les identifiants du groupe,
 * pour qu'un retrait les écarte toutes.
 */
export function groupCapabilities<T extends TranslatableCapability>(caps: T[], language: string | undefined): (T & { ids: string[] })[] {
  const groups = new Map<string, (T & { ids: string[] })>();
  for (const c of caps) {
    const key = capabilityLabel(c, language).toLowerCase().replace(/\s+/g, " ").trim();
    const prev = groups.get(key);
    if (!prev) { groups.set(key, { ...c, ids: [c.id] }); continue; }
    const better = (STATUS_RANK[c.status ?? ""] ?? 0) > (STATUS_RANK[prev.status ?? ""] ?? 0)
      || ((STATUS_RANK[c.status ?? ""] ?? 0) === (STATUS_RANK[prev.status ?? ""] ?? 0) && (c.confidence ?? 0) > (prev.confidence ?? 0));
    groups.set(key, better ? { ...c, ids: [...prev.ids, c.id] } : { ...prev, ids: [...prev.ids, c.id] });
  }
  return [...groups.values()];
}
