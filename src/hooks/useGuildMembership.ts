import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { useCallback } from "react";

export type GuildMembershipRow = {
  id: string;
  user_id: string;
  guild_id: string;
  role: "guest" | "member";
  joined_at: string;
  membership_expires_at: string | null;
  status?: string | null;
  current_period_end?: string | null;
  cancel_at_period_end?: boolean | null;
  last_payment_at?: string | null;
  /** Cotisation en euros : renseignés pour le payeur seulement. */
  stripe_customer_id?: string | null;
  payer_user_id?: string | null;
  chosen_fee_credits?: number | null;
};

type GuildLike = {
  membership_duration_months?: number | null;
  members_only_quests?: boolean;
  members_only_events?: boolean;
  members_only_voting?: boolean;
  enable_membership?: boolean;
  euro_membership_enabled?: boolean | null;
};

export function isActiveMember(
  membership: GuildMembershipRow | null | undefined,
  guild: GuildLike | null | undefined
): boolean {
  if (!membership || membership.role !== "member") return false;
  if (membership.status && !["active", "grace"].includes(membership.status)) return false;
  const end = membership.current_period_end ?? membership.membership_expires_at;
  if (!end) return true;
  // Renouvellement en Coins refusé faute de solde : le membre garde ses droits pendant 7 jours de grâce.
  const graceMs = membership.status === "grace" ? 7 * 86_400_000 : 0;
  return new Date(end).getTime() + graceMs > Date.now();
}

/** Règles « adhérents à jour » de « Qui peut… », et la colonne de `guilds` qui porte chacune. */
const DUES_RULE_FLAGS = { voting: "members_only_voting", quests: "members_only_quests", events: "members_only_events" } as const;
export type GuildDuesRule = keyof typeof DUES_RULE_FLAGS;

/**
 * Règle « seuls les adhérents à jour de cotisation » (vote, création de quêtes ou d'événements). Même règle que la base
 * (`guild_members_only_allows`, qui l'impose aux quêtes et aux événements) : case non cochée ou guilde sans cotisation,
 * rien n'est restreint ; les admins passent ; sinon il faut une cotisation en ordre (`guild_dues_in_order` : formules
 * actives, sièges compris, Coins payés), jamais lue dans le résumé seul.
 */
export function guildDuesGate(
  guild: GuildLike | null,
  rule: GuildDuesRule,
  { isAdmin, duesInOrder }: { isAdmin: boolean; duesInOrder: boolean | undefined },
): "allowed" | "dues_required" {
  if (isAdmin || !guild?.[DUES_RULE_FLAGS[rule]]) return "allowed";
  if (!(guild.euro_membership_enabled || guild.enable_membership)) return "allowed";
  return duesInOrder ? "allowed" : "dues_required";
}

/** La guilde réserve-t-elle quelque chose aux adhérents à jour ? Sinon, inutile de lire la cotisation. */
export const guildHasDuesRules = (guild: GuildLike | null | undefined): boolean =>
  !!guild && !!(guild.euro_membership_enabled || guild.enable_membership)
  && Object.values(DUES_RULE_FLAGS).some((flag) => !!guild[flag]);

/** Message à montrer quand la base refuse une création réservée aux adhérents (clé i18n), sinon null. */
export function guildDuesErrorKey(message: string | null | undefined): string | null {
  if (message?.includes("members_only_quests")) return "guildDuesRules.questsRefused";
  if (message?.includes("members_only_events")) return "guildDuesRules.eventsRefused";
  return null;
}

/** Cotisation en ordre (formules actives, sièges compris, Coins payés). Ne lit rien si `enabled` est faux. */
export function useGuildDuesInOrder(guildId: string | undefined, enabled: boolean): boolean | undefined {
  const { session } = useAuth();
  const userId = session?.user?.id;
  const { data } = useQuery({
    queryKey: ["guild-dues-in-order", guildId, userId],
    enabled: enabled && !!guildId && !!userId,
    queryFn: async (): Promise<boolean> => {
      const { data, error } = await supabase.rpc("guild_dues_in_order" as never, { _guild_id: guildId, _user_id: userId } as never);
      if (error) throw error;
      return data === true;
    },
  });
  return data;
}

export function useGuildMembership(guildId: string | undefined) {
  const { t } = useTranslation();
  const { session } = useAuth();
  const userId = session?.user?.id;
  const { toast } = useToast();
  const qc = useQueryClient();

  const queryKey = ["guild-membership", guildId, userId];

  const { data: membership = null, isLoading } = useQuery({
    queryKey,
    enabled: !!guildId && !!userId,
    queryFn: async (): Promise<GuildMembershipRow | null> => {
      const { data, error } = await supabase
        .from("user_guild_memberships" as any)
        .select("*")
        .eq("user_id", userId!)
        .eq("guild_id", guildId!)
        .maybeSingle();
      if (error) throw error;
      return (data as any) as GuildMembershipRow | null;
    },
  });

  // Latest application (used to gate paid membership behind approval)
  const { data: application = null } = useQuery({
    queryKey: ["guild-application", guildId, userId],
    enabled: !!guildId && !!userId,
    queryFn: async () => {
      const { data } = await supabase
        .from("guild_applications" as any)
        .select("id, status, created_at")
        .eq("guild_id", guildId!)
        .eq("applicant_user_id", userId!)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      return (data as any) ?? null;
    },
  });

  const isGuest = membership?.role === "guest";
  const isMember = membership?.role === "member";

  const refresh = useCallback(() => {
    qc.invalidateQueries({ queryKey });
    qc.invalidateQueries({ queryKey: ["guild-application", guildId, userId] });
    qc.invalidateQueries({ queryKey: ["profile"] });
    qc.invalidateQueries({ queryKey: ["xp-credits"] });
    qc.invalidateQueries({ queryKey: ["guild-income", guildId] });
  }, [qc, queryKey, guildId, userId]);

  const joinAsGuest = useCallback(async () => {
    if (!userId || !guildId) return;
    if (membership) {
      toast({ title: t("uiUseGuildMembership.youReAlreadyPartOfThis") });
      return;
    }
    const { error } = await supabase
      .from("user_guild_memberships" as any)
      .insert({ user_id: userId, guild_id: guildId, role: "guest", status: "active" });
    if (error) {
      toast({ title: t("uiUseGuildMembership.failedToJoin"), variant: "destructive" });
      return;
    }
    toast({ title: t("uiUseGuildMembership.youJoinedThisGuildAsA") });
    refresh();
  }, [userId, guildId, membership, toast, refresh]);

  const becomeMember = useCallback(async (chosenAmount?: number) => {
    if (!userId || !guildId) return false;

    const { data, error } = await supabase.functions.invoke("guild-membership-pay", {
      body: { guild_id: guildId, chosen_amount: chosenAmount },
    });

    const errMsg = (data as any)?.error || (error as any)?.message;
    if (error || (data as any)?.error) {
      toast({
        title: t("uiUseGuildMembership.paymentCouldNotBeCompleted"),
        description: errMsg ?? t("uiUseGuildMembership.pleaseTryAgain"),
        variant: "destructive",
      });
      return false;
    }

    const amount = (data as any)?.amount ?? 0;
    toast({
      title: t("uiUseGuildMembership.membershipActivated"),
      description: `${amount} Coins were transferred to the guild. Your remaining balance: ${(data as any)?.new_balance ?? "—"} Coins.`,
    });
    refresh();
    return true;
  }, [userId, guildId, toast, refresh]);

  const cancelRenewal = useCallback(
    async (cancel: boolean) => {
      if (!membership) return;
      const { error } = await supabase
        .from("user_guild_memberships" as any)
        .update({ cancel_at_period_end: cancel })
        .eq("id", membership.id);
      if (error) {
        toast({ title: t("uiUseGuildMembership.couldNotUpdateRenewal"), variant: "destructive" });
        return;
      }
      toast({
        title: cancel ? t("uiUseGuildMembership.renewalStopped") : t("uiUseGuildMembership.renewalReactivated"),
        description: cancel
          ? t("uiUseGuildMembership.yourMembershipStaysActiveUntilThe")
          : t("uiUseGuildMembership.yourMembershipWillRenewAutomaticallyAgain"),
      });
      refresh();
    },
    [membership, toast, refresh]
  );

  return {
    membership: membership as GuildMembershipRow | null,
    application,
    isGuest,
    isMember,
    isLoading,
    refresh,
    joinAsGuest,
    becomeMember,
    cancelRenewal,
  };
}
