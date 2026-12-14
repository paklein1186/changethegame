/**
 * Suggestions de modification d'une fiche (20270117170000) : quelqu'un qui ne gère pas une guilde, une organisation ou
 * une quête (souvent par son assistant, outil MCP `suggest_entity_edit`) propose de changer sa fiche publique ; ses
 * responsables acceptent (la modification s'écrit avec leurs droits, `decide_entity_edit`) ou refusent. Ici seulement
 * la mise en forme : ce qui change, champ par champ, et l'adresse où l'on décide.
 *
 * Le connecteur MCP regroupe ce module (par pendingActions) et esbuild efface les annotations : chaque paramètre a une
 * valeur par défaut dont le type se déduit.
 */
export type SuggestionEntityType = "GUILD" | "COMPANY" | "QUEST";

export interface EntityEditSuggestion {
  id: string;
  entity_type: SuggestionEntityType;
  entity_id: string;
  suggested_by: string;
  changes: Record<string, string | null>;
  reason: string | null;
  assistant: string | null;
  created_at: string;
}

export interface SuggestionChange {
  field: string;
  before: string | null;
  after: string | null;
}

/** Champs dont l'écran connaît le libellé (`entityEdit.fields.*`) ; un autre champ s'affiche sous son nom. */
export const SUGGESTION_FIELDS = [
  "name", "title", "description", "mission_statement", "sector",
  "logo_url", "banner_url", "cover_image_url",
  "website_url", "linkedin_url", "twitter_url", "instagram_url",
] as const;

const text = (v: unknown = null): string | null => {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s === "" ? null : s;
};

/** Ce que la suggestion change encore par rapport à la fiche telle qu'elle est (un champ déjà à jour disparaît). */
export function suggestionChanges(
  changes: Record<string, unknown> | null = Object({}),
  current: Record<string, unknown> | null = Object({}),
): SuggestionChange[] {
  const now: Record<string, unknown> = Object(current ?? {});
  return Object.entries(Object(changes ?? {}))
    .map(([field, after]) => ({ field, before: text(now[field]), after: text(after) }))
    .filter((c) => c.before !== c.after);
}

/** Adresse de la fiche, à l'endroit où ses responsables décident. */
export function suggestionsHref(type: string = "", id: string = ""): string {
  const base = type === "GUILD" ? "/guilds/" : type === "COMPANY" ? "/companies/" : "/quests/";
  return `${base}${id}#suggestions`;
}
