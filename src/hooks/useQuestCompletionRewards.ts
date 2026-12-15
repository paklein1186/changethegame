import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useToast } from "@/hooks/use-toast";
import { useXpCredits } from "@/hooks/useXpCredits";
import { XP_EVENT_TYPES } from "@/lib/xpCreditsConfig";
import { creditedPeople, unpaidCredits, type XpRewardClaim } from "@/lib/xpRewardClaims";
import {
  questCompletionRewards, validatedTaskRewards,
  type ClosingQuest, type RewardOp, type ValidatedTask,
} from "@/lib/questClosingRewards";

/** Ce que la base a versé : la réponse de fin de quête, et toutes les réponses (tâches validées comprises). */
export interface RewardOpsResult { completion: XpRewardClaim | null; claims: XpRewardClaim[] }

/**
 * Exécute une liste de récompenses (src/lib/questClosingRewards.ts) par claim_xp_reward. Rend ce que la base a versé,
 * et ce que le séquestre de la quête n'a pas couvert.
 */
export function useRewardOps() {
  const { claimReward } = useXpCredits();
  return useCallback(async (ops: RewardOp[]): Promise<RewardOpsResult> => {
    let completion: XpRewardClaim | null = null;
    const claims: XpRewardClaim[] = [];
    for (const op of ops) {
      // Comme avant : l'XP de la personne qui a créé la quête s'annonce, le reste est silencieux.
      const res = await claimReward(op.kind, op.entityId,
        op.kind === "quest_completed" ? [XP_EVENT_TYPES.QUEST_COMPLETED_CREATOR] : false);
      if (res) claims.push(res);
      if (op.kind === "quest_completed") completion = res;
    }
    return { completion, claims };
  }, [claimReward]);
}

/** Dit, s'il y a lieu, les crédits que le séquestre de la quête n'a pas couverts. */
export function useUnpaidCreditsNotice() {
  const { t } = useTranslation();
  const { toast } = useToast();
  return useCallback((claims: (XpRewardClaim | null | undefined)[]) => {
    const unpaid = unpaidCredits(claims);
    if (unpaid.credits <= 0) return;
    toast({
      title: t("questEscrow.creditsNotPaidTitle"),
      description: t("questEscrow.creditsNotPaid", { credits: unpaid.credits, count: unpaid.people }),
      variant: "destructive",
    });
  }, [t, toast]);
}

/**
 * Récompenses de fin de quête, partagées par Paramètres → Général, la page de la quête, « Clôturer la quête » et le
 * connecteur MCP (même liste d'opérations, src/lib/questClosingRewards.ts), pour qu'une quête close par l'un ou l'autre
 * soit récompensée de la même façon.
 */
export function useQuestCompletionRewards() {
  const { t } = useTranslation();
  const { toast } = useToast();
  const run = useRewardOps();
  const noticeUnpaid = useUnpaidCreditsNotice();

  return useCallback(async (quest: ClosingQuest, validated: ValidatedTask[] = []) => {
    const { completion, claims } = await run([...validatedTaskRewards(validated), ...questCompletionRewards(quest)]);
    const perUser = Number(quest.credit_reward) || 0;
    const paid = completion ? creditedPeople(completion) : 0;
    if (perUser > 0 && paid > 0) {
      toast({ title: t("questEscrow.creditsPaid", { credits: perUser, count: paid }) });
    }
    noticeUnpaid(claims);
    toast({ title: t("uiQuestSettings.questCompleted"), description: t("uiQuestSettings.xpAndRewardsHaveBeenDistributed") });
  }, [run, toast, t, noticeUnpaid]);
}
