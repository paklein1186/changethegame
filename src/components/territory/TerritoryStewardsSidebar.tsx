/**
 * TerritoryStewardsSidebar.tsx
 * Sidebar widget displaying territory stewards with request stewardship functionality.
 * Requests and decisions go through request_territory_stewardship / decide_territory_stewardship: the screen never
 * writes the stewardship link itself (PA's decision, 2026-12-15: stewards are validated by a steward in place).
 * Invitations (kind « invitation ») are answered by the invited person only (TerritoryStewardInvitation), never here.
 */

import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Shield, UserPlus, Loader2, Check, Clock, X } from "lucide-react";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { decideTerritoryStewardship, requestTerritoryStewardship, STEWARDSHIP_REQUEST_KIND } from "@/lib/territoryStewardship";

interface TerritoryStewardsSidebarProps {
  territoryId: string;
  territoryName: string;
  stewards: Array<{ user_id: string; name: string; avatar_url: string | null }>;
  isPioneerTerritory: boolean;
  userXpLevel: number;
}

export function TerritoryStewardsSidebar({
  territoryId,
  territoryName,
  stewards,
  isPioneerTerritory,
  userXpLevel,
}: TerritoryStewardsSidebarProps) {
  const { t } = useTranslation();
  const currentUser = useCurrentUser();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const isAuthenticated = !!currentUser.id;
  const isSteward = stewards.some(s => s.user_id === currentUser.id);
  const canRequest = isAuthenticated && !isSteward && !isPioneerTerritory && userXpLevel >= 1;

  // Check existing request
  const { data: existingRequest } = useQuery({
    queryKey: ["stewardship-request", territoryId, currentUser.id],
    enabled: canRequest,
    staleTime: 60_000,
    queryFn: async () => {
      const { data } = await (supabase
        .from("stewardship_requests" as any)
        .select("id, status") as any)
        .eq("territory_id", territoryId)
        .eq("requester_user_id", currentUser.id)
        .eq("kind", STEWARDSHIP_REQUEST_KIND)
        .eq("status", "pending")
        .limit(1)
        .maybeSingle();
      return data as { id: string; status: string } | null;
    },
  });

  // Pending requests for stewards to review
  const { data: pendingRequests = [] } = useQuery({
    queryKey: ["stewardship-pending-requests", territoryId],
    enabled: isSteward,
    staleTime: 30_000,
    queryFn: async () => {
      const { data } = await (supabase
        .from("stewardship_requests" as any)
        .select("id, requester_user_id, created_at, motivation") as any)
        .eq("territory_id", territoryId)
        .eq("kind", STEWARDSHIP_REQUEST_KIND)
        .eq("status", "pending");
      if (!data || data.length === 0) return [];
      const userIds = data.map((r: any) => r.requester_user_id);
      const { data: profiles } = await supabase
        .from("profiles")
        .select("user_id, name, avatar_url")
        .in("user_id", userIds);
      const profileMap = new Map((profiles ?? []).map(p => [p.user_id, p]));
      return data.map((r: any) => ({
        ...r,
        name: profileMap.get(r.requester_user_id)?.name ?? t("stewardsSidebar.unknown"),
        avatar_url: profileMap.get(r.requester_user_id)?.avatar_url ?? null,
      }));
    },
  });

  const requestMutation = useMutation({
    mutationFn: () => requestTerritoryStewardship(territoryId, null),
    onSuccess: () => {
      toast({ title: t("stewardsSidebar.toast.requestSent"), description: t("stewardsSidebar.toast.requestSentDesc") });
      queryClient.invalidateQueries({ queryKey: ["stewardship-request", territoryId] });
    },
    onError: () => {
      toast({ title: t("stewardsSidebar.toast.requestFailed"), variant: "destructive" });
    },
  });

  // The database checks that the decider is a steward of this territory (or a platform admin) and writes the link.
  const decideMutation = useMutation({
    mutationFn: ({ requestId, approve }: { requestId: string; approve: boolean }) => decideTerritoryStewardship(requestId, approve),
    onSuccess: (status) => {
      toast({ title: t(status === "approved" ? "stewardsSidebar.toast.approved" : "stewardsSidebar.toast.rejected") });
      queryClient.invalidateQueries({ queryKey: ["stewardship-pending-requests", territoryId] });
      queryClient.invalidateQueries({ queryKey: ["territory-portal-stewards", territoryId] });
      queryClient.invalidateQueries({ queryKey: ["home-pending-actions"] });
    },
    onError: () => {
      toast({ title: t("stewardsSidebar.toast.decideFailed"), variant: "destructive" });
    },
  });

  return (
    <div className="rounded-xl border border-border bg-card p-4 space-y-4">
      <div className="flex items-center gap-2">
        <Shield className="h-4 w-4 text-primary" />
        <h3 className="text-sm font-semibold text-foreground">{t("stewardsSidebar.title")}</h3>
        {stewards.length > 0 && (
          <Badge variant="secondary" className="text-[11px] ml-auto">{stewards.length}</Badge>
        )}
      </div>

      {stewards.length === 0 ? (
        <p className="text-xs text-muted-foreground">{t("stewardsSidebar.noneYet")}</p>
      ) : (
        <div className="space-y-2">
          {stewards.map(s => (
            <Link
              key={s.user_id}
              to={`/users/${s.user_id}`}
              className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-muted/50 transition-colors"
            >
              <Avatar className="h-7 w-7">
                <AvatarImage src={s.avatar_url ?? undefined} />
                <AvatarFallback className="text-[11px]">{s.name?.charAt(0) ?? "?"}</AvatarFallback>
              </Avatar>
              <span className="text-xs font-medium text-foreground truncate">{s.name}</span>
            </Link>
          ))}
        </div>
      )}

      {/* Request stewardship button */}
      {canRequest && !existingRequest && (
        <Button
          size="sm"
          variant="outline"
          className="w-full gap-1.5 text-xs"
          onClick={() => requestMutation.mutate()}
          disabled={requestMutation.isPending}
        >
          {requestMutation.isPending ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : (
            <UserPlus className="h-3 w-3" />
          )}
          {t("stewardsSidebar.requestStewardship")}
        </Button>
      )}

      {existingRequest && (
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground bg-muted/50 rounded-lg px-3 py-2">
          <Clock className="h-3 w-3" />
          {t("stewardsSidebar.requestPending")}
        </div>
      )}

      {!isAuthenticated && !isPioneerTerritory && stewards.length > 0 && (
        <p className="text-[11px] text-muted-foreground">{t("stewardsSidebar.loginToRequest")}</p>
      )}

      {/* Pending requests for stewards */}
      {isSteward && pendingRequests.length > 0 && (
        <div className="space-y-2 pt-2 border-t border-border">
          <p className="text-[11px] font-medium text-muted-foreground">{t("stewardsSidebar.pendingRequests")}</p>
          {pendingRequests.map((req: any) => (
            <div key={req.id} className="flex items-center gap-2 rounded-lg bg-muted/30 px-2 py-1.5">
              <Avatar className="h-6 w-6">
                <AvatarImage src={req.avatar_url ?? undefined} />
                <AvatarFallback className="text-[11px]">{req.name?.charAt(0)}</AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium truncate">{req.name}</p>
                {req.motivation && <p className="text-[11px] text-muted-foreground line-clamp-2">{req.motivation}</p>}
              </div>
              <Button
                size="sm"
                variant="ghost"
                className="h-9 w-9 sm:h-7 sm:w-7 p-0 text-success-foreground hover:text-success-foreground"
                aria-label={t("iconLabels.approve")}
                title={t("iconLabels.approve")}
                onClick={() => decideMutation.mutate({ requestId: req.id, approve: true })}
                disabled={decideMutation.isPending}
              >
                <Check className="h-3.5 w-3.5" />
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-9 w-9 sm:h-7 sm:w-7 p-0 text-destructive hover:text-destructive/80"
                aria-label={t("iconLabels.decline")}
                title={t("iconLabels.decline")}
                onClick={() => decideMutation.mutate({ requestId: req.id, approve: false })}
                disabled={decideMutation.isPending}
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
