import { useCallback, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { sendNotifications } from "@/lib/sendNotifications";
import { useAuth } from "@/hooks/useAuth";
import { usePersona } from "@/hooks/usePersona";
import { useToast } from "@/hooks/use-toast";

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

// Session-level guard: prevents the same milestone being awarded twice
// when several checks run concurrently (stale React Query cache).
const inFlightMilestones = new Set<string>();

// ─── Hook: useMilestones ────────────────────────────────────
export function useMilestones() {
  const { user } = useAuth();
  const { persona } = usePersona();
  const qc = useQueryClient();
  const { toast } = useToast();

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

  // Acknowledge a milestone popup
  const acknowledgeMilestone = useCallback(
    async (milestoneId: string) => {
      if (!user?.id) return;
      await supabase
        .from("user_milestones")
        .update({ acknowledged_at: new Date().toISOString() })
        .eq("user_id", user.id)
        .eq("milestone_id", milestoneId);

      // Update last popup time on profile
      await supabase
        .from("profiles")
        .update({ last_milestone_popup_at: new Date().toISOString() } as any)
        .eq("user_id", user.id);

      qc.invalidateQueries({ queryKey: ["user-milestones", user.id] });
    },
    [user?.id, qc]
  );

  // Complete a milestone + deliver reward
  const completeMilestone = useCallback(
    async (milestoneCode: string) => {
      if (!user?.id) return;
      const milestone = milestones.find((m) => m.code === milestoneCode);
      if (!milestone) return;

      // Guard against duplicate awards within the same session/tab
      const guardKey = `${user.id}:${milestone.id}`;
      if (inFlightMilestones.has(guardKey)) return;
      inFlightMilestones.add(guardKey);

      try {
      // Check cached state first
      const existing = userMilestones.find((u) => u.milestone_id === milestone.id);
      if (existing?.completed_at) return;

      // Authoritative check against the DB (cache may be stale → duplicate rewards)
      const { data: dbRow } = await supabase
        .from("user_milestones")
        .select("completed_at")
        .eq("user_id", user.id)
        .eq("milestone_id", milestone.id)
        .maybeSingle();
      if ((dbRow as any)?.completed_at) return;

      // Upsert user_milestone
      const { error } = await supabase.from("user_milestones").upsert(
        {
          user_id: user.id,
          milestone_id: milestone.id,
          completed_at: new Date().toISOString(),
          reward_delivered: milestone.reward_type !== "NONE",
        },
        { onConflict: "user_id,milestone_id" }
      );
      if (error) return;


      // Deliver reward
      if (milestone.reward_type === "XP" && milestone.reward_amount > 0) {
        // Insert XP event
        await supabase.from("xp_events").insert({
          user_id: user.id,
          event_type: "MILESTONE_REWARD",
          xp_amount: milestone.reward_amount,
          source_entity_type: "milestone",
          source_entity_id: milestone.id,
        } as any);
        // Update profile XP
        const { data: profile } = await supabase
          .from("profiles")
          .select("xp")
          .eq("user_id", user.id)
          .single();
        if (profile) {
          await supabase
            .from("profiles")
            .update({ xp: (profile.xp ?? 0) + milestone.reward_amount })
            .eq("user_id", user.id);
        }
      } else if (milestone.reward_type === "CREDITS" && milestone.reward_amount > 0) {
        // Insert credit transaction
        await supabase.from("credit_transactions").insert({
          user_id: user.id,
          type: "EARNED_ACTION",
          amount: milestone.reward_amount,
          source: `Milestone: ${milestone.title}`,
          related_entity_type: "milestone",
          related_entity_id: milestone.id,
        });
        // Update profile credits
        const { data: profile } = await supabase
          .from("profiles")
          .select("credits_balance")
          .eq("user_id", user.id)
          .single();
        if (profile) {
          await supabase
            .from("profiles")
            .update({ credits_balance: (profile.credits_balance ?? 0) + milestone.reward_amount })
            .eq("user_id", user.id);
        }
      }

      // Create notification — always explicit about WHAT was achieved and WHY
      await sendNotifications({
        user_id: user.id,
        type: "milestone_completed",
        title: `Milestone unlocked: ${milestone.title}`,
        body:
          milestone.reward_type === "XP"
            ? `+${milestone.reward_amount} XP for "${milestone.title}"${milestone.description ? ` — ${milestone.description}` : ""}`
            : milestone.reward_type === "CREDITS"
            ? `+${milestone.reward_amount} Credits for "${milestone.title}"${milestone.description ? ` — ${milestone.description}` : ""}`
            : milestone.reward_type === "BADGE"
            ? `New badge for "${milestone.title}"`
            : `Milestone completed: ${milestone.title}`,
        related_entity_type: "milestone",
        related_entity_id: milestone.id,
        deep_link_url: "/me/milestones",
      });

      qc.invalidateQueries({ queryKey: ["user-milestones", user.id] });
      qc.invalidateQueries({ queryKey: ["user-profile"] });
      } finally {
        inFlightMilestones.delete(guardKey);
      }
    },
    [user?.id, milestones, userMilestones, qc]

  );

  return {
    milestones: milestonesWithProgress,
    completedCount,
    totalCount,
    pendingPopup,
    acknowledgeMilestone,
    completeMilestone,
  };
}
