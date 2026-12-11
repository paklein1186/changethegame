// Statuts écrits depuis cet écran et pas encore relus depuis la base.
// Cocher plusieurs sous-tâches de suite lance plusieurs relectures : une relecture partie avant
// l'écriture suivante ramenait l'ancien statut, et la tâche cochée réapparaissait.
// On garde donc le statut écrit tant que la base ne l'a pas confirmé.

type WithStatus = { id: string; status: string };

export function withLocalStatus<T extends WithStatus>(subtasks: T[], local: ReadonlyMap<string, string>): T[] {
  if (local.size === 0) return subtasks;
  return subtasks.map((s) => (local.has(s.id) && local.get(s.id) !== s.status ? { ...s, status: local.get(s.id)! } : s));
}

// Les statuts que la base n'a pas encore confirmés (les autres n'ont plus besoin d'être gardés).
export function unconfirmedStatus(subtasks: WithStatus[], local: ReadonlyMap<string, string>): Map<string, string> {
  const next = new Map(local);
  for (const s of subtasks) if (next.get(s.id) === s.status) next.delete(s.id);
  return next;
}
