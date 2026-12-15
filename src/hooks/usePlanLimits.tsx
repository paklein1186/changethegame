import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useUserRoles } from "@/lib/admin";
import { CREDIT_COSTS } from "@/lib/xpCreditsConfig";
import { kindState, type PlanExtraKind, type PlanUsage } from "@/lib/subscriptionPlans";

// Le coût d'une création au-delà du plan vient de la base (my_plan_usage) ; ces valeurs ne servent qu'avant sa réponse.
export const EXTRA_QUEST_CREDIT_COST = CREDIT_COSTS.EXTRA_QUEST_CREATION;
export const EXTRA_GUILD_CREDIT_COST = 5;
export const EXTRA_POD_CREDIT_COST = CREDIT_COSTS.EXTRA_POD_CREATION;
export const EXTRA_COURSE_CREDIT_COST = 8;

// Legacy aliases
export const EXTRA_QUEST_XP_COST = EXTRA_QUEST_CREDIT_COST;
export const EXTRA_GUILD_XP_COST = EXTRA_GUILD_CREDIT_COST;
export const EXTRA_POD_XP_COST = EXTRA_POD_CREDIT_COST;

interface PlanLimits {
  freeQuestsPerWeek: number;
  maxGuildMemberships: number | null;
  maxGuildsCreated: number | null;
  maxPods: number | null;
  maxServicesActive: number | null;
  maxCourses: number | null;
  xpMultiplier: number;
  planName: string;
  planCode: string;
  monthlyIncludedCredits: number;
  visibilityRanking: "standard" | "priority" | "top";
  aiMuseMode: "basic" | "advanced" | "pro";
  canCreateCompany: boolean;
  customGuildTools: boolean;
  commissionDiscountPercent: number;
  maxTerritories: number | null;
  canCreateTerritory: boolean;
  maxAttachmentSizeMb: number;
  partnershipProposalsEnabled: boolean;
  fundraisingToolsEnabled: boolean;
  aiAgentsEnabled: boolean;
  territoryIntelligenceEnabled: boolean;
  memoryEngineEnabled: boolean;
  broadcastEnabled: boolean;
}

// Base gratuite (décision PA 2026-12-15) tant que la base n'a pas répondu.
const DEFAULT_PLAN: PlanLimits = {
  freeQuestsPerWeek: 2,
  maxGuildMemberships: null,
  maxGuildsCreated: 1,
  maxPods: 1,
  maxServicesActive: null,
  maxCourses: 1,
  xpMultiplier: 1.0,
  planName: "Free",
  planCode: "FREE",
  monthlyIncludedCredits: 20,
  visibilityRanking: "standard",
  aiMuseMode: "basic",
  canCreateCompany: false,
  customGuildTools: false,
  commissionDiscountPercent: 0,
  maxTerritories: 2,
  canCreateTerritory: false,
  maxAttachmentSizeMb: 10,
  partnershipProposalsEnabled: false,
  fundraisingToolsEnabled: false,
  aiAgentsEnabled: false,
  territoryIntelligenceEnabled: false,
  memoryEngineEnabled: false,
  broadcastEnabled: false,
};

const SUPERADMIN_PLAN: PlanLimits = {
  freeQuestsPerWeek: Infinity,
  maxGuildMemberships: null,
  maxGuildsCreated: null,
  maxPods: null,
  maxServicesActive: null,
  maxCourses: null,
  xpMultiplier: 2.0,
  planName: "Superadmin",
  planCode: "SUPERADMIN",
  monthlyIncludedCredits: Infinity,
  visibilityRanking: "top",
  aiMuseMode: "pro",
  canCreateCompany: true,
  customGuildTools: true,
  commissionDiscountPercent: 100,
  maxTerritories: null,
  canCreateTerritory: true,
  maxAttachmentSizeMb: 500,
  partnershipProposalsEnabled: true,
  fundraisingToolsEnabled: true,
  aiAgentsEnabled: true,
  territoryIntelligenceEnabled: true,
  memoryEngineEnabled: true,
  broadcastEnabled: true,
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function toPlanLimits(p: any): PlanLimits {
  return {
    freeQuestsPerWeek: p.free_quests_per_week ?? 2,
    maxGuildMemberships: p.max_guild_memberships ?? null,
    maxGuildsCreated: p.max_guilds_created ?? null,
    maxPods: p.max_pods ?? null,
    maxServicesActive: p.max_services_active ?? null,
    maxCourses: p.max_courses ?? null,
    xpMultiplier: Number(p.xp_multiplier) || 1.0,
    planName: p.name ?? "Free",
    planCode: p.code ?? "FREE",
    monthlyIncludedCredits: p.monthly_included_credits ?? 20,
    visibilityRanking: p.visibility_ranking ?? "standard",
    aiMuseMode: p.ai_muse_mode ?? "basic",
    canCreateCompany: p.can_create_company ?? false,
    customGuildTools: p.custom_guild_tools ?? false,
    commissionDiscountPercent: Number(p.commission_discount_percentage) || 0,
    maxTerritories: p.max_territories ?? null,
    canCreateTerritory: p.can_create_territory ?? false,
    maxAttachmentSizeMb: p.max_attachment_size_mb ?? 10,
    partnershipProposalsEnabled: p.partnership_proposals_enabled ?? false,
    fundraisingToolsEnabled: p.fundraising_tools_enabled ?? false,
    aiAgentsEnabled: p.ai_agents_enabled ?? false,
    territoryIntelligenceEnabled: p.territory_intelligence_enabled ?? false,
    memoryEngineEnabled: p.memory_engine_enabled ?? false,
    broadcastEnabled: p.broadcast_enabled ?? false,
  };
}

export type BuyExtraResult =
  | { ok: true; status: "bought" | "already" | "available" | "not_needed" }
  | { ok: false; reason: "insufficient_credits" | "error"; message?: string };

/**
 * Plan, compteurs et soldes de la personne. Les limites (quêtes par semaine, guildes et formations créées) sont tenues
 * par la base (`my_plan_usage`, déclencheur `plan_creation_limit`) ; une création au-delà s'achète en crédits avec
 * `buyExtra`, qui débite vraiment (`buy_plan_extra`). Le navigateur n'écrit jamais de solde.
 */
export function usePlanLimits({ enabled = true }: { enabled?: boolean } = {}) {
  const { session } = useAuth();
  const userId = session?.user?.id;
  const { isSuperAdmin } = useUserRoles(userId);

  const [plan, setPlan] = useState<PlanLimits>(DEFAULT_PLAN);
  const [usage, setUsage] = useState<PlanUsage | null>(null);
  const [userXp, setUserXp] = useState(0);
  const [userCredits, setUserCredits] = useState(0);
  const [userCtgBalance, setUserCtgBalance] = useState(0);
  const [userLevel, setUserLevel] = useState(1);
  const [podCount, setPodCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const fetchData = useCallback(async () => {
    if (!userId) {
      setLoading(false);
      return;
    }

    try {
      const [{ data: profile }, { data: planUsage }] = await Promise.all([
        supabase
          .from("profiles")
          .select("xp, xp_level, credits_balance, ctg_balance")
          .eq("user_id", userId)
          .maybeSingle(),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (supabase.rpc as any)("my_plan_usage"),
      ]);

      if (profile) {
        setUserXp(profile.xp ?? 0);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        setUserCredits((profile as any).credits_balance ?? 0);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        setUserCtgBalance(Number((profile as any).ctg_balance ?? 0));
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        setUserLevel((profile as any).xp_level ?? 1);
      }
      if (planUsage) {
        const u = planUsage as PlanUsage;
        setUsage(u);
        setPlan(toPlanLimits(u.plan));
      }
    } catch {
      // Use defaults on error
    } finally {
      setLoading(false);
    }
  }, [userId]);

  // enabled = false : rien n'est lu avant le premier refresh() (listes où la limite ne compte qu'au refus de la base).
  useEffect(() => {
    if (enabled) fetchData();
    else setLoading(false);
  }, [fetchData, enabled]);

  const effectivePlan = isSuperAdmin ? SUPERADMIN_PLAN : plan;
  const inGracePeriod = !!usage && !usage.is_superadmin && usage.grace_days_left > 0;
  const gracePeriodDaysLeft = usage?.grace_days_left ?? 0;

  const quest = kindState(usage, "quest");
  const guild = kindState(usage, "guild");
  const course = kindState(usage, "course");

  const freeQuestsRemaining = isSuperAdmin ? Infinity : quest.remaining;
  const questLimitReached = !isSuperAdmin && quest.reached;
  const extraQuestCost = quest.cost || EXTRA_QUEST_CREDIT_COST;
  const canAffordExtraQuest = !questLimitReached || userCredits >= extraQuestCost;

  // Les pods sont masqués par un autre chantier : leur limite reste celle d'avant, affichée seulement.
  const bypassPods = isSuperAdmin || inGracePeriod;
  const podLimitReached = bypassPods ? false : (effectivePlan.maxPods !== null && podCount >= effectivePlan.maxPods);
  const canAffordExtraPod = bypassPods || userCredits >= EXTRA_POD_CREDIT_COST;

  /** Achète une création au-delà du plan (une demande = un débit au plus). */
  const buyExtra = useCallback(async (kind: PlanExtraKind): Promise<BuyExtraResult> => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase.rpc as any)("buy_plan_extra", { p_kind: kind, p_request_id: crypto.randomUUID() });
    if (error) {
      return error.message === "insufficient_credits"
        ? { ok: false, reason: "insufficient_credits" }
        : { ok: false, reason: "error", message: error.message };
    }
    await fetchData();
    return { ok: true, status: (data as { status: "bought" | "already" | "available" | "not_needed" }).status };
  }, [fetchData]);

  /**
   * Dépense de crédits connue de la base (`spend_user_credits`, vrai débit, montant contrôlé par type). Sert encore au
   * pod en plus ; les créations au-delà du plan passent par `buyExtra`.
   */
  const spendCredits = useCallback(async (amount: number, type: string, source?: string, entityType?: string, entityId?: string) => {
    if (!userId) return false;
    if (isSuperAdmin || inGracePeriod) return true;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (supabase.rpc as any)("spend_user_credits", {
      _amount: amount, _type: type, _source: source ?? null, _related_entity_type: entityType ?? null, _related_entity_id: entityId ?? null,
    });
    if (error) return false;
    await fetchData();
    return true;
  }, [userId, isSuperAdmin, inGracePeriod, fetchData]);

  return {
    plan: effectivePlan,
    usage,
    loading,
    userXp,
    userCredits,
    userCtgBalance,
    userLevel,
    isCooperativeMember: usage?.is_cooperative_member ?? false,
    // Grace period
    inGracePeriod,
    gracePeriodDaysLeft,
    // Quest limits
    freeQuestsRemaining,
    questLimitReached,
    canAffordExtraQuest,
    extraQuestCost,
    weeklyQuestsUsed: usage?.usage.quest.used ?? 0,
    // Guild and course creation limits
    guildCreationLimitReached: !isSuperAdmin && guild.reached,
    extraGuildCost: guild.cost || EXTRA_GUILD_CREDIT_COST,
    courseCreationLimitReached: !isSuperAdmin && course.reached,
    extraCourseCost: course.cost || EXTRA_COURSE_CREDIT_COST,
    // Pod limits
    podCount,
    setPodCount,
    podLimitReached,
    canAffordExtraPod,
    // Actions
    buyExtra,
    spendCredits,
    refresh: fetchData,
  };
}
