import { useTranslation } from "react-i18next";
import { useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { type CreditTxType } from "@/lib/xpCreditsConfig";
import {
  claimXpRewardArgs, readXpRewardClaim, xpLinesToAnnounce,
  type XpRewardClaim, type XpRewardKind,
} from "@/lib/xpRewardClaims";

interface CreditParams {
  type: CreditTxType;
  amount: number;
  source?: string;
  relatedEntityType?: string;
  relatedEntityId?: string;
}

export function useXpCredits() {
  const { t } = useTranslation();
  const { toast } = useToast();

  // ── Claim an XP / credit reward (the database checks the fact and sets the amount) ──
  // `announce` : true annonce chaque ligne d'XP versée, une liste n'annonce que ces types, false rien (comme les
  // anciens appels « silencieux »).
  const claimReward = useCallback(
    async (kind: XpRewardKind, entityId: string | null | undefined, announce: boolean | string[] = true): Promise<XpRewardClaim | null> => {
      if (!entityId) return null;
      const { data, error } = await supabase.rpc("claim_xp_reward" as any, claimXpRewardArgs(kind, entityId));
      if (error) {
        console.error("claim_xp_reward error:", error.message);
        return null;
      }
      const claim = readXpRewardClaim(data);
      for (const line of xpLinesToAnnounce(claim, announce)) {
        toast({ title: `+${line.xp} XP`, description: formatXpType(line.type) });
      }
      return claim;
    },
    [toast]
  );

  // ── Spend Credits (via secure RPC) ────────────────────────
  const spendCredits = useCallback(
    async (userId: string, params: CreditParams): Promise<boolean> => {
      const cost = Math.abs(params.amount);

      const { error } = await supabase.rpc("spend_user_credits" as any, {
        _amount: cost,
        _type: params.type,
        _source: params.source ?? null,
        _related_entity_type: params.relatedEntityType ?? null,
        _related_entity_id: params.relatedEntityId ?? null,
      });

      if (error) {
        if (error.message?.includes("Insufficient credits")) {
          toast({
            title: t("uiUseXpCredits.notEnoughCredits"),
            description: t("uiUseXpCredits.youDonTHaveEnoughCredits"),
            variant: "destructive",
          });
        } else {
          console.error("spend_user_credits error:", error.message);
        }
        return false;
      }

      toast({ title: `−${cost} Credits`, description: params.source ?? t("uiUseXpCredits.creditsSpent") });
      return true;
    },
    [toast]
  );

  return { claimReward, spendCredits };
}

// ─── Helpers ────────────────────────────────────────────────
function formatXpType(type: string): string {
  const map: Record<string, string> = {
    QUEST_CREATED: "Quest created",
    QUEST_PUBLISHED: "Quest published",
    QUEST_COMPLETED_USER: "Quest completed",
    QUEST_COMPLETED_CREATOR: "Quest fully completed (creator)",
    POD_HOSTED: "Pod session hosted",
    POD_PARTICIPATED: "Pod session attended",
    SERVICE_DELIVERED: "Service delivered",
    SERVICE_RATED_5: "5-star rating received",
    COURSE_COMPLETED_LEARNER: "Course completed",
    COURSE_TEACHER_COMPLETED: "Course cohort completed (teacher)",
    ENDORSEMENT_RECEIVED: "Endorsement received",
    COMMENT_UPVOTED: "Comment upvoted",
    STEWARDSHIP_HOUSE_MONTH: "House stewardship (monthly)",
    STEWARDSHIP_TERRITORY_MONTH: "Territory curation (monthly)",
    MODERATION_RESOLVED: "Moderation report resolved",
    QUEST_UPDATE_CREATED: "Quest update posted",
    ACHIEVEMENT_RECEIVED: "Achievement earned",
    BOOKING_COMPLETED_PAID: "Paid booking completed",
    BOOKING_COMPLETED_FREE: "Free booking completed",
    BOOKING_ATTENDED: "Session attended",
    REFERRAL_REWARD: "Referral bonus",
    PROPOSAL_SUBMITTED: "Proposal submitted",
    PROPOSAL_ACCEPTED: "Proposal accepted",
    TERRITORY_MEMORY_CONTRIBUTED: "Territory knowledge contributed",
    POST_CREATED: "Post published",
    SERVICE_CREATED: "Service created",
    COURSE_CREATED: "Course created",
    EVENT_CREATED: "Event created",
    GUILD_JOINED: "Guild joined",
    COMPANY_JOINED: "Organization joined",
    POD_JOINED: "Pod joined",
    EVENT_REGISTERED: "Event registration",
    COURSE_ENROLLED: "Course enrollment",
    GOVERNANCE_VOTE_CAST: "Governance vote cast",
    REVIEW_GIVEN: "Review given",
    DOCUMENTATION_WRITTEN: "Documentation contributed",
    ECOLOGICAL_ANNOTATION: "Ecological annotation",
  };
  return map[type] ?? type.replace(/_/g, " ").toLowerCase();
}
