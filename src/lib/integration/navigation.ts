/**
 * Passer d'un dossier d'intégration à l'autre sur /integrer/<id> (PA, 2026-12-13) : les dossiers à traiter d'abord
 * (les plus récents en tête), puis ceux mis en attente. Après une décision (validé, mis en attente, supprimé), la page
 * ouvre le dossier à traiter suivant au lieu de renvoyer à l'accueil.
 */
export interface DraftNavRow { id: string; name: string | null; updated_at: string; held_at: string | null }

export function orderDrafts(rows: DraftNavRow[]): DraftNavRow[] {
  return [...rows].sort((a, b) =>
    Number(!!a.held_at) - Number(!!b.held_at) || b.updated_at.localeCompare(a.updated_at));
}

/** Le précédent et le suivant dans l'ordre affiché, en boucle ; null quand il n'y a qu'un dossier. */
export function neighbours(rows: DraftNavRow[], currentId: string): { prev: string | null; next: string | null; index: number } {
  const ordered = orderDrafts(rows);
  const i = ordered.findIndex((r) => r.id === currentId);
  if (i < 0 || ordered.length < 2) return { prev: null, next: null, index: i };
  return { prev: ordered[(i - 1 + ordered.length) % ordered.length].id, next: ordered[(i + 1) % ordered.length].id, index: i };
}

/** Le dossier à traiter qui suit celui qu'on vient de décider (jamais un dossier mis en attente) ; null s'il n'y en a plus. */
export function nextToReview(rows: DraftNavRow[], decidedId: string): string | null {
  const ordered = orderDrafts(rows);
  const i = ordered.findIndex((r) => r.id === decidedId);
  const after = [...ordered.slice(i + 1), ...ordered.slice(0, Math.max(i, 0))];
  return after.find((r) => r.id !== decidedId && !r.held_at)?.id ?? null;
}
