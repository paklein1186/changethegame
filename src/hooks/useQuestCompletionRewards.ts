import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useToast } from "@/hooks/use-toast";
import { useXpCredits } from "@/hooks/useXpCredits";
import { XP_EVENT_TYPES, CREDIT_TX_TYPES } from "@/lib/xpCreditsConfig";

interface CompletedQuest {
  id: string;
  title: string;
  created_by_user_id: string;
  credit_reward?: number | null;
  credit_budget?: number | null;
}

interface Participant { user_id: string; status?: string | null }

/**
 * Récompenses de fin de quête (XP de la personne qui l'a créée et des participants, crédits par participant,
 * budget de la quête dépensé par la personne qui clôt). Partagé par Paramètres → Général et « Clôturer la quête »,
 * pour qu'une quête close par l'un ou l'autre récompense de la même façon.
 */
export function useQuestCompletionRewards() {
  const { t } = useTranslation();
  const { toast } = useToast();
  const { grantXp, grantCredits, spendCredits } = useXpCredits();

  return useCallback(async (quest: CompletedQuest, participants: Participant[], closerId: string | null | undefined) => {
    await grantXp(quest.created_by_user_id, {
      type: XP_EVENT_TYPES.QUEST_COMPLETED_CREATOR,
      relatedEntityType: "quest",
      relatedEntityId: quest.id,
    });
    const accepted = participants.filter((p) => p.status === "ACCEPTED");
    for (const p of accepted.filter((p) => p.user_id !== quest.created_by_user_id)) {
      await grantXp(p.user_id, {
        type: XP_EVENT_TYPES.QUEST_COMPLETED_USER,
        relatedEntityType: "quest",
        relatedEntityId: quest.id,
      }, true);
    }
    const creditRewardPerUser = Number(quest.credit_reward) || 0;
    if (creditRewardPerUser > 0) {
      for (const p of accepted) {
        await grantCredits(p.user_id, {
          type: CREDIT_TX_TYPES.QUEST_REWARD_EARNED,
          amount: creditRewardPerUser,
          source: `Quest completed: ${quest.title}`,
          relatedEntityType: "quest",
          relatedEntityId: quest.id,
        }, true);
      }
      toast({ title: `${creditRewardPerUser} credits awarded to ${accepted.length} participant(s)` });
    }
    const creditBudgetVal = Number(quest.credit_budget) || 0;
    if (creditBudgetVal > 0 && closerId) {
      await spendCredits(closerId, {
        type: CREDIT_TX_TYPES.QUEST_BUDGET_SPENT,
        amount: creditBudgetVal,
        source: `Quest budget: ${quest.title}`,
        relatedEntityType: "quest",
        relatedEntityId: quest.id,
      });
    }
    toast({ title: t("uiQuestSettings.questCompleted"), description: t("uiQuestSettings.xpAndRewardsHaveBeenDistributed") });
  }, [grantXp, grantCredits, spendCredits, toast, t]);
}
