/**
 * Récompenses de la clôture d'une quête, en une seule liste d'opérations partagée par « Clôturer la quête »
 * (CloseQuestDialog), les réglages et la page de la quête (useQuestCompletionRewards) et le connecteur MCP
 * (close_quest), pour qu'une quête close par l'un ou l'autre soit récompensée de la même façon : celles d'une tâche
 * cochée pour chaque tâche validée par close_quest, puis celles de fin de quête.
 *
 * Les gains ne portent ni montant ni bénéficiaire : la base les calcule et ne les verse qu'une fois (claim_xp_reward,
 * src/lib/xpRewardClaims.ts). Les crédits se prennent sur le séquestre de la quête (décision de PA du 2026-12-15) ;
 * la clôture ne dépense plus rien sur le solde de la personne qui clôt : le budget de la quête est passé au séquestre
 * à sa publication (validate_quest_credit_budget), le dépenser une seconde fois le compterait deux fois.
 */
export type RewardOp = { op: "claim"; kind: "subtask_completed" | "quest_completed"; entityId: string };

export interface ClosingQuest {
  id: string;
  title: string;
  created_by_user_id: string;
  credit_reward?: number | null;
}
export interface ValidatedTask { id: string; title?: string; credit_reward?: number; people?: string[] }

// Le connecteur MCP est construit par esbuild, qui efface les annotations : chaque paramètre garde une valeur par défaut typée.
const ANY = (): any => JSON.parse("null");

/** Récompenses des tâches validées à la clôture : les mêmes que lorsqu'on coche une tâche. */
export function validatedTaskRewards(validated: ValidatedTask[] = ANY()): RewardOp[] {
  const ops: RewardOp[] = [];
  for (const task of validated ?? []) ops.push({ op: "claim", kind: "subtask_completed", entityId: task.id });
  return ops;
}

/** Récompenses de fin de quête : la base les fait valoir, sans montant ni bénéficiaire. */
export function questCompletionRewards(quest: ClosingQuest = ANY()): RewardOp[] {
  // Tableau vide puis push : esbuild efface l'annotation, et un tableau littéral fixerait la forme de ses éléments.
  const ops: RewardOp[] = [];
  ops.push({ op: "claim", kind: "quest_completed", entityId: quest.id });
  return ops;
}
