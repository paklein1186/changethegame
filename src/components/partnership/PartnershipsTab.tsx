import { notifText, notifColumns } from "@/lib/notificationText";
import { useTranslation } from "react-i18next";
import { useState } from "react";
import { Handshake, Send, Inbox, CheckCircle, XCircle, Clock, ExternalLink, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Card, CardContent } from "@/components/ui/card";
import { Link } from "react-router-dom";
import { usePartnershipsForEntity, usePartnerEntities, useUpdatePartnershipStatus } from "@/hooks/usePartnerships";
import { ProposePartnershipDialog } from "./ProposePartnershipDialog";
import { useToast } from "@/hooks/use-toast";
import { formatDistanceToNow } from "date-fns";
import { supabase } from "@/integrations/supabase/client";
import { sendNotifications } from "@/lib/sendNotifications";

interface Props {
  entityType: "GUILD" | "COMPANY";
  entityId: string;
  isAdmin: boolean;
}

export function PartnershipsTab({ entityType, entityId, isAdmin }: Props) {
  const { t } = useTranslation();
  const { data: partnerships, isLoading } = usePartnershipsForEntity(entityType, entityId);
  const { data: entityMap } = usePartnerEntities(partnerships);
  const updateStatus = useUpdatePartnershipStatus();
  const { toast } = useToast();
  const [proposeOpen, setProposeOpen] = useState(false);

  const map = entityMap ?? {};

  const accepted = (partnerships ?? []).filter((p: any) => p.status === "ACCEPTED");
  const outgoing = (partnerships ?? []).filter(
    (p: any) => p.status === "PENDING" && p.from_entity_type === entityType && p.from_entity_id === entityId
  );
  const incoming = (partnerships ?? []).filter(
    (p: any) => p.status === "PENDING" && (p.to_entity_type === entityType && p.to_entity_id === entityId)
  );

  const getPartnerKey = (p: any) => {
    if (p.from_entity_type === entityType && p.from_entity_id === entityId) {
      return `${p.to_entity_type}:${p.to_entity_id}`;
    }
    return `${p.from_entity_type}:${p.from_entity_id}`;
  };

  const getPartnerLink = (p: any) => {
    const key = getPartnerKey(p);
    const [type, id] = key.split(":");
    return type === "GUILD" ? `/guilds/${id}` : `/companies/${id}`;
  };

  const handleAction = async (id: string, status: "ACCEPTED" | "DECLINED" | "CANCELLED") => {
    try {
      await updateStatus.mutateAsync({ id, status });
      toast({ title: status === "ACCEPTED" ? t("uiPartnershipsTab.partnershipAccepted") : status === "DECLINED" ? t("uiPartnershipsTab.partnershipDeclined") : t("uiPartnershipsTab.requestWithdrawn") });

      // Notify requesting entity admins when accepted
      if (status === "ACCEPTED") {
        try {
          const partnership = (partnerships ?? []).find((p: any) => p.id === id);
          if (partnership) {
            const reqType = partnership.from_entity_type as "GUILD" | "COMPANY";
            const reqId = partnership.from_entity_id as string;
            const memberTable = reqType === "GUILD" ? "guild_members" : "company_members";
            const idCol = reqType === "GUILD" ? "guild_id" : "company_id";
            const { data: admins } = await supabase.from(memberTable as any).select("user_id, role").eq(idCol, reqId);
            const adminIds = (admins ?? [])
              .filter((m: any) => ["admin", "owner", "ADMIN", "OWNER"].includes(m.role))
              .map((m: any) => m.user_id);

            // Get accepting entity name
            const srcTable = entityType === "GUILD" ? "guilds" : "companies";
            const { data: srcEntity } = await supabase.from(srcTable).select("name").eq("id", entityId).maybeSingle();
            const srcName = (srcEntity as any)?.name ?? "A partner";
            const deepLink = reqType === "GUILD" ? `/guilds/${reqId}` : `/companies/${reqId}?tab=partnerships`;

            await sendNotifications(adminIds.map((adminId: string) => ({
              user_id: adminId,
              type: "UNIT_PARTNERSHIP_ACCEPTED",
              ...notifColumns(notifText("partnershipAccepted", { partner: srcName })),
              related_entity_type: reqType,
              related_entity_id: reqId,
              deep_link_url: deepLink,
            })));
          }
        } catch (e) {
          console.warn("[partnership-notif] Failed to notify requesting admins", e);
        }
      }
    } catch {
      toast({ title: t("uiPartnershipsTab.actionFailed"), variant: "destructive" });
    }
  };

  const PartnerCard = ({ p, showActions }: { p: any; showActions?: "incoming" | "outgoing" }) => {
  const { t } = useTranslation();
    const key = getPartnerKey(p);
    const entity = map[key];
    return (
      <Card className="overflow-hidden">
        <CardContent className="p-4 flex items-center gap-3">
          <Avatar className="h-10 w-10 rounded-lg">
            <AvatarImage src={entity?.logo_url ?? undefined} />
            <AvatarFallback className="rounded-lg">{entity?.name?.[0] ?? "?"}</AvatarFallback>
          </Avatar>
          <div className="flex-1 min-w-0">
            <Link to={getPartnerLink(p)} className="text-sm font-medium hover:text-primary transition-colors truncate block">
              {entity?.name ?? t("uiPartnershipsTab.unknown")}
            </Link>
            <div className="flex items-center gap-1.5 mt-0.5">
              <Badge variant="outline" className="text-[10px]">{(entity?.type ?? "") === "COMPANY" ? t("uiPartnershipsTab.tradOrg") : (entity?.type ?? "").toLowerCase()}</Badge>
              {p.partnership_type && p.partnership_type !== "ALLY" && (
                <Badge variant="secondary" className="text-[10px] capitalize">{p.partnership_type.toLowerCase()}</Badge>
              )}
              <span className="text-[10px] text-muted-foreground">
                {formatDistanceToNow(new Date(p.created_at), { addSuffix: true })}
              </span>
            </div>
            {p.notes && <p className="text-xs text-muted-foreground mt-1 line-clamp-1">{p.notes}</p>}
          </div>
          {showActions === "incoming" && isAdmin && (
            <div className="flex gap-1.5 shrink-0">
              <Button size="sm" variant="default" onClick={() => handleAction(p.id, "ACCEPTED")} disabled={updateStatus.isPending}>
                <CheckCircle className="h-3.5 w-3.5 mr-1" /> {t("uiPartnershipsTab.accept")}
              </Button>
              <Button size="sm" variant="outline" onClick={() => handleAction(p.id, "DECLINED")} disabled={updateStatus.isPending}>
                <XCircle className="h-3.5 w-3.5 mr-1" /> {t("uiPartnershipsTab.decline")}
              </Button>
            </div>
          )}
          {showActions === "outgoing" && isAdmin && (
            <Button size="sm" variant="ghost" onClick={() => handleAction(p.id, "CANCELLED")} disabled={updateStatus.isPending}>
              <X className="h-3.5 w-3.5 mr-1" /> {t("uiPartnershipsTab.withdraw")}
            </Button>
          )}
          {!showActions && isAdmin && (
            <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive shrink-0" onClick={() => handleAction(p.id, "CANCELLED")} disabled={updateStatus.isPending}>
              <X className="h-3.5 w-3.5 mr-1" /> {t("uiPartnershipsTab.end")}
            </Button>
          )}
          {!showActions && !isAdmin && (
            <Button size="icon" variant="ghost" asChild className="shrink-0">
              <Link to={getPartnerLink(p)}><ExternalLink className="h-4 w-4" /></Link>
            </Button>
          )}
        </CardContent>
      </Card>
    );
  };

  if (isLoading) return <p className="text-sm text-muted-foreground py-4">{t("uiPartnershipsTab.loadingPartnerships")}</p>;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h3 className="font-display text-lg font-semibold flex items-center gap-2">
          <Handshake className="h-5 w-5 text-primary" /> {t("uiPartnershipsTab.partnerships")}
        </h3>
        {isAdmin && (
          <Button size="sm" onClick={() => setProposeOpen(true)}>
            <Send className="h-4 w-4 mr-1" /> {t("uiPartnershipsTab.proposeAPartnership")}
          </Button>
        )}
      </div>

      {/* Incoming requests */}
      {isAdmin && incoming.length > 0 && (
        <div>
          <h4 className="text-sm font-medium flex items-center gap-1.5 mb-2">
            <Inbox className="h-4 w-4" /> {t("uiPartnershipsTab.incomingRequests")}{incoming.length})
          </h4>
          <div className="space-y-2">
            {incoming.map((p: any) => <PartnerCard key={p.id} p={p} showActions="incoming" />)}
          </div>
        </div>
      )}

      {/* Outgoing requests */}
      {isAdmin && outgoing.length > 0 && (
        <div>
          <h4 className="text-sm font-medium flex items-center gap-1.5 mb-2">
            <Clock className="h-4 w-4" /> {t("uiPartnershipsTab.pendingOutgoing")}{outgoing.length})
          </h4>
          <div className="space-y-2">
            {outgoing.map((p: any) => <PartnerCard key={p.id} p={p} showActions="outgoing" />)}
          </div>
        </div>
      )}

      {/* Active partners */}
      <div>
        <h4 className="text-sm font-medium flex items-center gap-1.5 mb-2">
          <CheckCircle className="h-4 w-4 text-primary" /> {t("uiPartnershipsTab.activePartners")}{accepted.length})
        </h4>
        {accepted.length > 0 ? (
          <div className="space-y-2">
            {accepted.map((p: any) => <PartnerCard key={p.id} p={p} />)}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground py-4">
            {isAdmin
              ? t("uiPartnershipsTab.youDonTHavePartnersYet")
              : t("uiPartnershipsTab.noPartnersYet")}
          </p>
        )}
      </div>

      {/* Propose dialog */}
      {isAdmin && (
        <ProposePartnershipDialog
          open={proposeOpen}
          onOpenChange={setProposeOpen}
          fromEntityType={entityType}
          fromEntityId={entityId}
        />
      )}
    </div>
  );
}
