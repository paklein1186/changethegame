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

/**
 * Lien qui ouvre la clôture d'une quête sur sa page (`/quests/<id>?cloturer=1`) : Mon espace y envoie quand on coche
 * une quête, au lieu de la passer lui-même à COMPLETED et d'émettre des $CTG depuis le navigateur. Une quête ne se
 * termine que par close_quest, qui règle ses sous-tâches et verse ses récompenses une seule fois.
 */
export const CLOSE_QUEST_PARAM = "cloturer";

export const questCloseHref = (questId: string): string => `/quests/${questId}?${CLOSE_QUEST_PARAM}=1`;

/** Ce que la page fait d'une demande de clôture : ouvrir le dialogue (un responsable, quête ouverte) ou dire pourquoi non. */
export function closeRequestOutcome(canClose: boolean, quest: { status?: string | null; closed_at?: string | null }): "open" | "already_closed" | "not_allowed" {
  if (isQuestClosed(quest)) return "already_closed";
  return canClose ? "open" : "not_allowed";
}
