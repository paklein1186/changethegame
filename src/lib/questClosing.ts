/**
 * Clôture d'une quête (close_quest) : les sous-tâches pas faites sont toutes validées ou toutes bloquées, celles venues
 * du site d'une guilde comprises (process du 8/12 : une fois déménagée dans la quête, une tâche lui appartient).
 */
export type RemainingChoice = "validate" | "block";

interface TaskLike { status?: string | null }

export function closingSummary(tasks: TaskLike[]) {
  const done = tasks.filter((x) => x.status === "DONE").length;
  return { total: tasks.length, done, remaining: tasks.length - done };
}

/** Une sous-tâche pas faite d'une quête close est bloquée : elle se lit, elle ne bouge plus. */
export const isSubtaskBlocked = (task: TaskLike, questClosed: boolean): boolean => questClosed && task.status !== "DONE";

/** Quête close (terminée ou annulée) : la base l'a datée (closed_at) et n'y accepte plus d'écriture, sauf des responsables. */
export const isQuestClosed = (quest: { status?: string | null; closed_at?: string | null } | null | undefined): boolean =>
  !!quest && (!!quest.closed_at || quest.status === "COMPLETED" || quest.status === "CANCELLED");
