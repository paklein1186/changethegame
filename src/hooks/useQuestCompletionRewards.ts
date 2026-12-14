import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useToast } from "@/hooks/use-toast";
import { useXpCredits } from "@/hooks/useXpCredits";
import { XP_EVENT_TYPES, type CreditTxType, type XpEventType } from "@/lib/xpCreditsConfig";
import {
  questCompletionRewards, validatedTaskRewards,
  type ClosingParticipant, type ClosingQuest, type RewardOp, type ValidatedTask,
} from "@/lib/questClosingRewards";

/** Exécute une liste de récompenses (src/lib/questClosingRewards.ts) avec les appels de la personne connectée. */
export function useRewardOps() {
  const { grantXp, grantCredits, spendCredits } = useXpCredits();
  return useCallback(async (ops: RewardOp[]) => {
    for (const op of ops) {
      if (op.op === "xp") {
        await grantXp(op.userId, { type: op.type as XpEventType, amount: op.amount, relatedEntityType: op.relatedEntityType, relatedEntityId: op.relatedEntityId },
          op.type !== XP_EVENT_TYPES.QUEST_COMPLETED_CREATOR);
      } else if (op.op === "credits") {
        await grantCredits(op.userId, { type: op.type as CreditTxType, amount: op.amount, source: op.source, relatedEntityType: op.relatedEntityType, relatedEntityId: op.relatedEntityId }, true);
      } else {
        await spendCredits(op.userId, { type: op.type as CreditTxType, amount: op.amount, source: op.source, relatedEntityType: op.relatedEntityType, relatedEntityId: op.relatedEntityId });
      }
    }
  }, [grantXp, grantCredits, spendCredits]);
}

/**
 * Récompenses de fin de quête, partagées par Paramètres → Général, « Clôturer la quête » et le connecteur MCP
 * (même liste d'opérations, src/lib/questClosingRewards.ts), pour qu'une quête close par l'un ou l'autre soit
 * récompensée de la même façon.
 */
export function useQuestCompletionRewards() {
  const { t } = useTranslation();
  const { toast } = useToast();
  const run = useRewardOps();

  return useCallback(async (quest: ClosingQuest, participants: ClosingParticipant[], closerId: string | null | undefined, validated: ValidatedTask[] = []) => {
    const ops = [...validatedTaskRewards(validated), ...questCompletionRewards(quest, participants, closerId ?? null)];
    await run(ops);
    const perUser = Number(quest.credit_reward) || 0;
    if (perUser > 0) {
      const accepted = participants.filter((p) => p.status === "ACCEPTED").length;
      toast({ title: `${perUser} credits awarded to ${accepted} participant(s)` });
    }
    toast({ title: t("uiQuestSettings.questCompleted"), description: t("uiQuestSettings.xpAndRewardsHaveBeenDistributed") });
  }, [run, toast, t]);
}
