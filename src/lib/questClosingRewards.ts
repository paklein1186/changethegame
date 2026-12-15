import { CREDIT_TX_TYPES } from "./xpRewards";

/**
 * Récompenses de la clôture d'une quête, en une seule liste d'opérations partagée par « Clôturer la quête »
 * (CloseQuestDialog), les réglages (useQuestCompletionRewards) et le connecteur MCP (close_quest), pour qu'une quête
 * close par l'un ou l'autre soit récompensée de la même façon : celles d'une tâche cochée pour chaque tâche validée par
 * close_quest, puis celles de fin de quête, puis le budget dépensé par la personne qui clôt.
 *
 * Les gains ne portent ni montant ni bénéficiaire : la base les calcule et ne les verse qu'une fois (claim_xp_reward,
 * src/lib/xpRewardClaims.ts). Seule la dépense du budget, prise sur le solde de la personne connectée
 * (spend_user_credits), garde son montant.
 */
export type RewardOp =
  | { op: "claim"; kind: "subtask_completed" | "quest_completed"; entityId: string }
  | { op: "spend"; userId: string; type: string; amount: number; source: string; relatedEntityType: string; relatedEntityId: string };

export interface ClosingQuest {
  id: string;
  title: string;
  created_by_user_id: string;
  credit_reward?: number | null;
  credit_budget?: number | null;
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

/** Récompenses de fin de quête, puis le budget dépensé par la personne qui clôt. */
export function questCompletionRewards(quest: ClosingQuest = ANY(), closerId: string | null = ANY()): RewardOp[] {
  // Tableau vide puis push : esbuild efface l'annotation, et un tableau littéral fixerait la forme de ses éléments.
  const ops: RewardOp[] = [];
  ops.push({ op: "claim", kind: "quest_completed", entityId: quest.id });
  const budget = Number(quest.credit_budget) || 0;
  if (budget > 0 && closerId) {
    ops.push({ op: "spend", userId: closerId, type: CREDIT_TX_TYPES.QUEST_BUDGET_SPENT, amount: budget,
      source: `Quest budget: ${quest.title}`, relatedEntityType: "quest", relatedEntityId: quest.id });
  }
  return ops;
}
