/**
 * Réponse acceptée → tâche dans « Travail » (PA, 2026-12-28) : la base crée la sous-tâche et la relie au besoin
 * (`quest_subtask_need_links`, migration 20270119600000). L'écran montre de quel besoin vient une tâche, et cocher la
 * tâche marque la réponse « réalisée » quand c'est une de ses parties qui coche (la base vérifie).
 */
export interface SubtaskNeedLink {
  subtask_id: string;
  need_id: string;
  proposal_id: string;
  need_title: string | null;
}

export function needLinkMap(rows: Omit<SubtaskNeedLink, "need_title">[], needs: { id: string; title: string | null }[]) {
  const title = new Map(needs.map((n) => [n.id, n.title]));
  return new Map(rows.map((r) => [r.subtask_id, { ...r, need_title: title.get(r.need_id) ?? null }]));
}

/** Les besoins ouverts d'une quête, rangés pour le haut de « Travail » : ceux qui attendent une réponse d'abord. */
export interface OpenNeedSummary {
  id: string;
  title: string;
  category: string | null;
  pending: number;
  handled: boolean;
}

export function sortOpenNeeds<T extends Pick<OpenNeedSummary, "pending" | "handled" | "title">>(needs: T[]): T[] {
  return [...needs].sort((a, b) =>
    (b.pending > 0 ? 1 : 0) - (a.pending > 0 ? 1 : 0)
    || Number(a.handled) - Number(b.handled)
    || a.title.localeCompare(b.title, "fr"));
}
