import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { usePersona } from "@/hooks/usePersona";

// ─── Types ──────────────────────────────────────────────────
export interface Milestone {
  id: string;
  code: string;
  title: string;
  description: string | null;
  subtitle: string | null;
  reward_type: "XP" | "CREDITS" | "BADGE" | "NONE";
  reward_amount: number;
  persona_visibility: "ALL" | "CREATIVE" | "IMPACT" | "HYBRID";
  trigger_type: string;
  trigger_config: Record<string, any>;
  is_enabled: boolean;
  sort_order: number;
  icon: string;
  phase: "discover" | "contribute" | "create" | "structure";
}

export interface MilestoneEvidence {
  url: string;
  path: string;
  name: string;
  type: string;
  size: number;
  uploaded_at: string;
}

export interface UserMilestone {
  id: string;
  user_id: string;
  milestone_id: string;
  completed_at: string | null;
  acknowledged_at: string | null;
  reward_delivered: boolean;
  evidence?: MilestoneEvidence[];
}

export interface MilestoneWithProgress extends Milestone {
  userMilestone?: UserMilestone;
  isCompleted: boolean;
  isAcknowledged: boolean;
}

// Lecture seule : un jalon ne se valide ni ne se récompense depuis le navigateur (décision de PA du 2026-12-11,
// « Mes parcours » calcule les étapes depuis l'état réel ; completeMilestone retiré le 2026-12-15).

// ─── Hook: useMilestones ────────────────────────────────────
export function useMilestones() {
  const { user } = useAuth();
  const { persona } = usePersona();

  // Fetch all enabled milestones
  const { data: milestones = [] } = useQuery({
    queryKey: ["milestones"],
    queryFn: async () => {
      const { data } = await supabase
        .from("milestones")
        .select("*")
        .eq("is_enabled", true)
        .order("sort_order");
      return (data ?? []).map((d: any) => ({
        ...d,
        subtitle: d.subtitle ?? null,
        phase: d.phase ?? "discover",
      })) as Milestone[];
    },
    staleTime: 300_000,
  });

  // Fetch user's milestone progress
  const { data: userMilestones = [] } = useQuery({
    queryKey: ["user-milestones", user?.id],
    queryFn: async () => {
      const { data } = await supabase
        .from("user_milestones")
        .select("*")
        .eq("user_id", user!.id);
      return (data ?? []) as unknown as UserMilestone[];
    },
    enabled: !!user?.id,
    staleTime: 30_000,
  });

  // Filter milestones by persona visibility
  const visibleMilestones = useMemo(() => {
    return milestones.filter((m) => {
      if (m.persona_visibility === "ALL") return true;
      if (persona === "HYBRID") return true;
      return m.persona_visibility === persona;
    });
  }, [milestones, persona]);

  // Merge milestones with user progress
  const milestonesWithProgress: MilestoneWithProgress[] = useMemo(() => {
    return visibleMilestones.map((m) => {
      const um = userMilestones.find((u) => u.milestone_id === m.id);
      return {
        ...m,
        userMilestone: um,
        isCompleted: !!um?.completed_at,
        isAcknowledged: !!um?.acknowledged_at,
      };
    });
  }, [visibleMilestones, userMilestones]);

  const completedCount = milestonesWithProgress.filter((m) => m.isCompleted).length;
  const totalCount = milestonesWithProgress.length;

  // Get the next unacknowledged completed milestone for popup
  const pendingPopup = useMemo(() => {
    return milestonesWithProgress.find((m) => m.isCompleted && !m.isAcknowledged);
  }, [milestonesWithProgress]);

  return {
    milestones: milestonesWithProgress,
    completedCount,
    totalCount,
    pendingPopup,
  };
}
