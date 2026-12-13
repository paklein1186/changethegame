/**
 * « Inspirations » de la home (PA, 2026-12-13) : quêtes et guildes proches des siennes, dont on ne fait pas partie,
 * lues par `my_inspirations()` (une seule requête, droits de la personne). Ici seulement le tirage et les liens.
 */
export type InspirationReason = "themes" | "my_skills" | "same_needs" | "resources";

export interface Inspiration {
  kind: "quest" | "guild";
  id: string;
  name: string;
  picture: string | null;
  description: string | null;
  guild_name: string | null;
  reasons: Partial<Record<InspirationReason, string[]>>;
  score: number;
  last_active: string | null;
}

/** L'ordre d'affichage des raisons : ce qui touche à ses compétences et à ses besoins d'abord. */
export const REASON_ORDER: InspirationReason[] = ["my_skills", "resources", "same_needs", "themes"];

/**
 * Un tirage par affichage parmi les plus proches (comme les opportunités de la home) : on découvre autre chose à
 * chaque visite sans perdre les plus pertinentes, qui restent dans le premier tiers.
 */
export function pickInspirations(rows: readonly Inspiration[], seed: number, count: number): Inspiration[] {
  const pool = rows.slice(0, Math.max(count * 3, count));
  let state = seed >>> 0;
  for (let i = pool.length - 1; i > 0; i--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = Math.floor((state / 4294967296) * (i + 1));
    const a = pool[i];
    const b = pool[j];
    if (a && b) { pool[i] = b; pool[j] = a; }
  }
  return pool.slice(0, count);
}

export function inspirationHref(item: Pick<Inspiration, "kind" | "id">): string {
  return item.kind === "quest" ? `/quests/${item.id}` : `/guilds/${item.id}`;
}

/** Les raisons à montrer, dans l'ordre, avec au plus deux libellés chacune. */
export function inspirationReasons(item: Pick<Inspiration, "reasons">): { reason: InspirationReason; labels: string[] }[] {
  return REASON_ORDER
    .map((reason) => ({ reason, labels: (item.reasons?.[reason] ?? []).filter(Boolean).slice(0, 2) }))
    .filter((r) => r.labels.length > 0);
}
