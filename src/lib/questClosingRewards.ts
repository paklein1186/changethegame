import { CREDIT_TX_TYPES, XP_EVENT_TYPES, XP_REWARDS } from "./xpRewards";

/**
 * Récompenses de la clôture d'une quête, en une seule liste d'opérations partagée par « Clôturer la quête »
 * (CloseQuestDialog), les réglages (useQuestCompletionRewards) et le connecteur MCP (close_quest), pour qu'une quête
 * close par l'un ou l'autre soit récompensée de la même façon : celles d'une tâche cochée pour chaque tâche validée par
 * close_quest, puis celles de fin de quête (XP de la personne qui l'a créée et des participants acceptés, crédits par
 * participant, budget dépensé par la personne qui clôt). Chaque écran exécute la liste avec ses propres appels
 * (grant_user_xp, grant_user_credits, spend_user_credits), avec les droits de la personne connectée.
 */
export type RewardOp =
  | { op: "xp"; userId: string; type: string; amount: number; relatedEntityType: string; relatedEntityId: string }
  | { op: "credits"; userId: string; type: string; amount: number; source: string; relatedEntityType: string; relatedEntityId: string }
  | { op: "spend"; userId: string; type: string; amount: number; source: string; relatedEntityType: string; relatedEntityId: string };

export interface ClosingQuest {
  id: string;
  title: string;
  created_by_user_id: string;
  credit_reward?: number | null;
  credit_budget?: number | null;
}
export interface ValidatedTask { id: string; title: string; credit_reward: number; people: string[] }
export interface ClosingParticipant { user_id: string; status?: string | null }

// Le connecteur MCP est construit par esbuild, qui efface les annotations : chaque paramètre garde une valeur par défaut typée.
const ANY = (): any => JSON.parse("null");

/** Récompenses des tâches validées à la clôture : les mêmes que lorsqu'on coche une tâche. */
export function validatedTaskRewards(validated: ValidatedTask[] = ANY()): RewardOp[] {
  const ops: RewardOp[] = [];
  for (const task of validated ?? []) {
    for (const person of task.people ?? []) {
      ops.push({ op: "xp", userId: person, type: XP_EVENT_TYPES.SUBTASK_COMPLETED, amount: XP_REWARDS[XP_EVENT_TYPES.SUBTASK_COMPLETED] ?? 0,
        relatedEntityType: "quest_subtask", relatedEntityId: task.id });
      if (Number(task.credit_reward) > 0) {
        ops.push({ op: "credits", userId: person, type: CREDIT_TX_TYPES.QUEST_REWARD_EARNED, amount: Number(task.credit_reward),
          source: `Subtask: ${task.title}`, relatedEntityType: "quest_subtask", relatedEntityId: task.id });
      }
    }
  }
  return ops;
}

/** Récompenses de fin de quête. */
export function questCompletionRewards(quest: ClosingQuest = ANY(), participants: ClosingParticipant[] = ANY(), closerId: string | null = ANY()): RewardOp[] {
  const ops: RewardOp[] = [];
  ops.push({ op: "xp", userId: quest.created_by_user_id, type: XP_EVENT_TYPES.QUEST_COMPLETED_CREATOR,
    amount: XP_REWARDS[XP_EVENT_TYPES.QUEST_COMPLETED_CREATOR] ?? 0, relatedEntityType: "quest", relatedEntityId: quest.id });
  // Boucles plutôt que filter : esbuild efface les annotations, et un paramètre de rappel sans type échoue au contrôle Deno.
  const accepted: ClosingParticipant[] = [];
  for (const p of participants ?? []) if (p.status === "ACCEPTED") accepted.push(p);
  for (const p of accepted) {
    if (p.user_id === quest.created_by_user_id) continue;
    ops.push({ op: "xp", userId: p.user_id, type: XP_EVENT_TYPES.QUEST_COMPLETED_USER,
      amount: XP_REWARDS[XP_EVENT_TYPES.QUEST_COMPLETED_USER] ?? 0, relatedEntityType: "quest", relatedEntityId: quest.id });
  }
  const perUser = Number(quest.credit_reward) || 0;
  if (perUser > 0) {
    for (const p of accepted) {
      ops.push({ op: "credits", userId: p.user_id, type: CREDIT_TX_TYPES.QUEST_REWARD_EARNED, amount: perUser,
        source: `Quest completed: ${quest.title}`, relatedEntityType: "quest", relatedEntityId: quest.id });
    }
  }
  const budget = Number(quest.credit_budget) || 0;
  if (budget > 0 && closerId) {
    ops.push({ op: "spend", userId: closerId, type: CREDIT_TX_TYPES.QUEST_BUDGET_SPENT, amount: budget,
      source: `Quest budget: ${quest.title}`, relatedEntityType: "quest", relatedEntityId: quest.id });
  }
  return ops;
}
