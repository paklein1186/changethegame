/**
 * TerritoryStewardInvitation.tsx
 * Shown on a territory page to the person a steward (or a platform admin) invited to join its stewards: they accept or
 * decline here, and « À traiter » (territory_steward_invitation) links to this page. The database checks it is their
 * own invitation and writes the stewardship link (respond_territory_stewardship_invitation, PA's decisions of
 * 2026-12-15); nothing else is written by the screen.
 */
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Loader2, Shield, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import {
  respondTerritoryStewardshipInvitation, STEWARDSHIP_INVITATION_KIND, StewardshipRequestError,
} from "@/lib/territoryStewardship";

interface Props {
  territoryId: string;
  territoryName: string;
  userId: string | null | undefined;
}

interface PendingInvitation {
  id: string;
  inviterName: string | null;
}

function invitationQueryKey(territoryId: string, userId: string | null | undefined) {
  return ["territory-steward-invitation", territoryId, userId ?? null] as const;
}

export function TerritoryStewardInvitation({ territoryId, territoryName, userId }: Props) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: invitation } = useQuery({
    queryKey: invitationQueryKey(territoryId, userId),
    enabled: !!userId && !!territoryId,
    staleTime: 60_000,
    queryFn: async (): Promise<PendingInvitation | null> => {
      const { data } = await (supabase.from("stewardship_requests" as any).select("id, invited_by_user_id") as any)
        .eq("territory_id", territoryId)
        .eq("requester_user_id", userId)
        .eq("kind", STEWARDSHIP_INVITATION_KIND)
        .eq("status", "pending")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!data) return null;
      const row = data as { id: string; invited_by_user_id: string | null };
      let inviterName: string | null = null;
      if (row.invited_by_user_id) {
        const { data: profile } = await supabase
          .from("profiles_public" as any)
          .select("name")
          .eq("user_id", row.invited_by_user_id)
          .maybeSingle();
        inviterName = ((profile as { name?: string | null } | null)?.name ?? "").trim() || null;
      }
      return { id: row.id, inviterName };
    },
  });

  const respond = useMutation({
    mutationFn: (accept: boolean) => respondTerritoryStewardshipInvitation(invitation!.id, accept),
    onSuccess: (answer) => {
      const key = answer === "approved" ? "accepted" : answer === "withdrawn" ? "withdrawn" : "declined";
      toast({ title: t(`stewardInvitation.toast.${key}`, { territory: territoryName }) });
      queryClient.invalidateQueries({ queryKey: ["territory-steward-invitation", territoryId] });
      queryClient.invalidateQueries({ queryKey: ["territory-portal-stewards", territoryId] });
      queryClient.invalidateQueries({ queryKey: ["territory-is-admin", territoryId] });
      queryClient.invalidateQueries({ queryKey: ["home-pending-actions"] });
    },
    onError: (error) => {
      const reason = error instanceof StewardshipRequestError ? error.reason : "failed";
      toast({
        title: t(reason === "alreadyDecided" ? "stewardInvitation.toast.alreadyAnswered" : "stewardInvitation.toast.failed"),
        variant: "destructive",
      });
      queryClient.invalidateQueries({ queryKey: ["territory-steward-invitation", territoryId] });
    },
  });

  if (!invitation) return null;

  return (
    <div className="mb-4 rounded-xl border border-primary/30 bg-primary/5 p-4 flex flex-col sm:flex-row sm:items-center gap-3">
      <Shield className="h-5 w-5 text-primary shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-foreground">{t("stewardInvitation.title", { territory: territoryName })}</p>
        <p className="text-xs text-muted-foreground">
          {invitation.inviterName
            ? t("stewardInvitation.byPerson", { name: invitation.inviterName })
            : t("stewardInvitation.byUnknown")}{" "}
          {t("stewardInvitation.explain")}
        </p>
      </div>
      <div className="flex gap-2 shrink-0">
        <Button size="sm" className="gap-1.5" onClick={() => respond.mutate(true)} disabled={respond.isPending}>
          {respond.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
          {t("stewardInvitation.accept")}
        </Button>
        <Button size="sm" variant="outline" className="gap-1.5" onClick={() => respond.mutate(false)} disabled={respond.isPending}>
          <X className="h-3.5 w-3.5" />
          {t("stewardInvitation.decline")}
        </Button>
      </div>
    </div>
  );
}
