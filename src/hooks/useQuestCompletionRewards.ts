import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useToast } from "@/hooks/use-toast";
import { useXpCredits } from "@/hooks/useXpCredits";
import { XP_EVENT_TYPES, type CreditTxType } from "@/lib/xpCreditsConfig";
import { creditedPeople, type XpRewardClaim } from "@/lib/xpRewardClaims";
import {
  questCompletionRewards, validatedTaskRewards,
  type ClosingQuest, type RewardOp, type ValidatedTask,
} from "@/lib/questClosingRewards";

/**
 * Exécute une liste de récompenses (src/lib/questClosingRewards.ts) : les gains par claim_xp_reward, la dépense du
 * budget sur le solde de la personne connectée. Rend ce que la base a versé pour la fin de quête.
 */
export function useRewardOps() {
  const { claimReward, spendCredits } = useXpCredits();
  return useCallback(async (ops: RewardOp[]): Promise<XpRewardClaim | null> => {
    let completion: XpRewardClaim | null = null;
    for (const op of ops) {
      if (op.op === "claim") {
        // Comme avant : l'XP de la personne qui a créé la quête s'annonce, le reste est silencieux.
        const res = await claimReward(op.kind, op.entityId,
          op.kind === "quest_completed" ? [XP_EVENT_TYPES.QUEST_COMPLETED_CREATOR] : false);
        if (op.kind === "quest_completed") completion = res;
      } else {
        await spendCredits(op.userId, { type: op.type as CreditTxType, amount: op.amount, source: op.source, relatedEntityType: op.relatedEntityType, relatedEntityId: op.relatedEntityId });
      }
    }
    return completion;
  }, [claimReward, spendCredits]);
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

  return useCallback(async (quest: ClosingQuest, closerId: string | null | undefined, validated: ValidatedTask[] = []) => {
    const completion = await run([...validatedTaskRewards(validated), ...questCompletionRewards(quest, closerId ?? null)]);
    const perUser = Number(quest.credit_reward) || 0;
    const paid = completion ? creditedPeople(completion) : 0;
    if (perUser > 0 && paid > 0) {
      toast({ title: `${perUser} credits awarded to ${paid} participant(s)` });
    }
    toast({ title: t("uiQuestSettings.questCompleted"), description: t("uiQuestSettings.xpAndRewardsHaveBeenDistributed") });
  }, [run, toast, t]);
}
