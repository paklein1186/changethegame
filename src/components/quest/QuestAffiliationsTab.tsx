import { useTranslation } from "react-i18next";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Link2, X, Loader2, Shield, Building2, Plus, Clock, CheckCircle2, XCircle, MapPin } from "lucide-react";
import { SearchableSelect } from "@/components/SearchableSelect";
import { Button } from "@/components/ui/button";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";

interface Props {
  questId: string;
  quest: any;
}

interface Affiliation {
  id: string;
  entity_type: "GUILD" | "COMPANY";
  entity_id: string;
  status: string;
  name: string;
  logo_url: string | null;
}

export function QuestAffiliationsTab({ questId, quest }: Props) {
  const { t } = useTranslation();
  const currentUser = useCurrentUser();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [saving, setSaving] = useState(false);
  const [addEntityType, setAddEntityType] = useState<"GUILD" | "COMPANY">("GUILD");
  const [addEntityId, setAddEntityId] = useState<string>("");

  // Fetch current affiliations with resolved names
  const { data: affiliations = [], isLoading } = useQuery({
    queryKey: ["quest-affiliations", questId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("quest_affiliations" as any)
        .select("id, entity_type, entity_id, status")
        .eq("quest_id", questId);
      if (error) throw error;
      const rows = (data ?? []) as any[];
      const results: Affiliation[] = [];
      for (const row of rows) {
        if (row.entity_type === "GUILD") {
          const { data: g } = await supabase.from("guilds").select("id, name, logo_url").eq("id", row.entity_id).maybeSingle();
          if (g) results.push({ id: row.id, entity_type: "GUILD", entity_id: g.id, status: row.status, name: g.name, logo_url: g.logo_url });
        } else {
          const { data: c } = await supabase.from("companies").select("id, name, logo_url").eq("id", row.entity_id).maybeSingle();
          if (c) results.push({ id: row.id, entity_type: "COMPANY", entity_id: c.id, status: row.status, name: c.name, logo_url: c.logo_url });
        }
      }
      return results;
    },
  });

  // Fetch guilds where current user is a member
  const { data: myGuilds = [] } = useQuery({
    queryKey: ["my-guilds-for-quest", currentUser.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("guild_members")
        .select("guild_id, guilds!inner(id, name, logo_url, is_deleted)")
        .eq("user_id", currentUser.id);
      if (error) throw error;
      return (data ?? [])
        .filter((m: any) => !m.guilds?.is_deleted)
        .map((m: any) => ({ id: m.guilds.id, name: m.guilds.name, logo_url: m.guilds.logo_url }));
    },
    enabled: !!currentUser.id,
  });

  // Fetch companies where current user is a member
  const { data: myCompanies = [] } = useQuery({
    queryKey: ["my-companies-for-quest", currentUser.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("company_members")
        .select("company_id, companies!inner(id, name, logo_url, is_deleted)")
        .eq("user_id", currentUser.id);
      if (error) throw error;
      return (data ?? [])
        .filter((m: any) => !m.companies?.is_deleted)
        .map((m: any) => ({ id: m.companies.id, name: m.companies.name, logo_url: m.companies.logo_url }));
    },
    enabled: !!currentUser.id,
  });

  // Toutes les guildes et organisations peuvent recevoir une demande : leurs admins l'approuvent ou la refusent.
  // Celles dont la personne est membre viennent en tête.
  const { data: allEntities = [] } = useQuery({
    queryKey: ["affiliation-candidates", addEntityType],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = addEntityType === "GUILD"
        ? await supabase.from("guilds").select("id, name").eq("is_deleted", false).eq("is_approved", true).eq("is_draft", false).order("name").limit(1000)
        : await supabase.from("companies").select("id, name").eq("is_deleted", false).order("name").limit(1000);
      if (error) throw error;
      return (data ?? []) as { id: string; name: string }[];
    },
  });
  const availableOptions = useMemo(() => {
    const mine = new Set((addEntityType === "GUILD" ? myGuilds : myCompanies).map((e: any) => e.id));
    const taken = new Set(affiliations.filter((a) => a.entity_type === addEntityType).map((a) => a.entity_id));
    return allEntities
      .filter((e) => !taken.has(e.id))
      .map((e) => ({ value: e.id, label: mine.has(e.id) ? `${e.name} · ${t("uiQuestAffiliationsTab.youAreMember")}` : e.name, mine: mine.has(e.id) }))
      .sort((a, b) => Number(b.mine) - Number(a.mine) || a.label.localeCompare(b.label))
      .map(({ value, label }) => ({ value, label }));
  }, [allEntities, myGuilds, myCompanies, affiliations, addEntityType, t]);

  const addAffiliation = async () => {
    if (!addEntityId) return;
    setSaving(true);
    const { error } = await supabase.from("quest_affiliations" as any).insert({
      quest_id: questId,
      entity_type: addEntityType,
      entity_id: addEntityId,
      created_by_user_id: currentUser.id,
      status: "PENDING",
    } as any);
    if (error) {
      toast({ title: t("uiQuestAffiliationsTab.errorSendingRequest"), description: error.message, variant: "destructive" });
    } else {
      qc.invalidateQueries({ queryKey: ["quest-affiliations", questId] });
      qc.invalidateQueries({ queryKey: ["quest", questId] });
      toast({ title: t("uiQuestAffiliationsTab.affiliationRequestSent"), description: t("uiQuestAffiliationsTab.theEntityAdminsWillReviewYour") });
      setAddEntityId("");
    }
    setSaving(false);
  };

  const removeAffiliation = async (affiliationId: string) => {
    setSaving(true);
    const { error } = await supabase.from("quest_affiliations" as any).delete().eq("id", affiliationId);
    if (error) {
      toast({ title: t("uiQuestAffiliationsTab.errorRemovingAffiliation"), description: error.message, variant: "destructive" });
    } else {
      await syncLegacyIds();
      qc.invalidateQueries({ queryKey: ["quest-affiliations", questId] });
      qc.invalidateQueries({ queryKey: ["quest", questId] });
      toast({ title: t("uiQuestAffiliationsTab.affiliationRemoved") });
    }
    setSaving(false);
  };

  const syncLegacyIds = async () => {
    const { data: allAffs } = await supabase
      .from("quest_affiliations" as any)
      .select("entity_type, entity_id, status")
      .eq("quest_id", questId);
    const rows = (allAffs ?? []) as any[];
    const approved = rows.filter(r => r.status === "APPROVED");
    const firstGuild = approved.find(r => r.entity_type === "GUILD")?.entity_id || null;
    const firstCompany = approved.find(r => r.entity_type === "COMPANY")?.entity_id || null;
    await supabase.from("quests").update({
      guild_id: firstGuild,
      company_id: firstCompany,
    } as any).eq("id", questId);
  };

  const statusBadge = (status: string) => {
    switch (status) {
      case "PENDING":
        return <Badge variant="outline" className="text-[11px] gap-1 text-warning-foreground border-warning/30"><Clock className="h-2.5 w-2.5" /> {t("uiQuestAffiliationsTab.pending")}</Badge>;
      case "APPROVED":
        return <Badge variant="outline" className="text-[11px] gap-1 text-success-foreground border-success/30"><CheckCircle2 className="h-2.5 w-2.5" /> {t("uiQuestAffiliationsTab.approved")}</Badge>;
      case "REJECTED":
        return <Badge variant="outline" className="text-[11px] gap-1 text-destructive border-destructive/30"><XCircle className="h-2.5 w-2.5" /> {t("uiQuestAffiliationsTab.declined")}</Badge>;
      default:
        return null;
    }
  };

  return (
    <div className="space-y-5 max-w-lg">
      <div className="rounded-xl border border-border bg-card p-5 space-y-5">
        <div>
          <h3 className="font-display font-semibold flex items-center gap-2">
            <Link2 className="h-4 w-4 text-primary" /> {t("uiQuestAffiliationsTab.entityAffiliations")}
          </h3>
          <p className="text-sm text-muted-foreground mt-1">
            {t("uiQuestAffiliationsTab.requestToAttachThisQuestTo")}
          </p>
        </div>

        {/* Current affiliations */}
        {isLoading ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> {t("uiQuestAffiliationsTab.loading")}
          </div>
        ) : affiliations.length === 0 ? (
          <p className="text-sm text-muted-foreground italic">{t("uiQuestAffiliationsTab.noEntitiesAttachedYetThisQuest")}</p>
        ) : (
          <div className="space-y-2">
            {affiliations.map((aff) => (
              <div key={aff.id} className="flex items-center justify-between rounded-lg border border-border bg-background p-3">
                <div className="flex items-center gap-3">
                  <Avatar className="h-8 w-8">
                    <AvatarImage src={aff.logo_url ?? undefined} />
                    <AvatarFallback className="text-xs">
                      {aff.entity_type === "GUILD" ? <Shield className="h-3.5 w-3.5" /> : <Building2 className="h-3.5 w-3.5" />}
                    </AvatarFallback>
                  </Avatar>
                  <div>
                    <p className="text-sm font-medium">{aff.name}</p>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <Badge variant="outline" className="text-[11px]">
                        {aff.entity_type === "GUILD" ? t("uiQuestAffiliationsTab.guild") : t("uiQuestAffiliationsTab.organization")}
                      </Badge>
                      {statusBadge(aff.status)}
                    </div>
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive"
                  onClick={() => removeAffiliation(aff.id)}
                  disabled={saving}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>
        )}

        {/* Add new affiliation */}
        <div className="space-y-3 pt-2 border-t border-border">
          <p className="text-sm font-medium">{t("uiQuestAffiliationsTab.requestAffiliation")}</p>
          <div className="flex gap-2">
            <Select value={addEntityType} onValueChange={(v) => { setAddEntityType(v as "GUILD" | "COMPANY"); setAddEntityId(""); }}>
              <SelectTrigger className="w-[140px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="GUILD">{t("uiQuestAffiliationsTab.guild")}</SelectItem>
                <SelectItem value="COMPANY">{t("uiQuestAffiliationsTab.organization")}</SelectItem>
              </SelectContent>
            </Select>
            <SearchableSelect
              value={addEntityId}
              onChange={setAddEntityId}
              options={availableOptions}
              allValue=""
              placeholder={addEntityType === "GUILD" ? t("uiQuestAffiliationsTab.pickGuild") : t("uiQuestAffiliationsTab.pickOrganization")}
              searchPlaceholder={addEntityType === "GUILD" ? t("uiQuestAffiliationsTab.searchGuild") : t("uiQuestAffiliationsTab.searchOrganization")}
              emptyText={addEntityType === "GUILD" ? t("uiQuestAffiliationsTab.noMoreGuildsAvailable") : t("uiQuestAffiliationsTab.noMoreOrganizationsAvailable")}
              className="h-10 flex-1 text-sm"
            />
          </div>
          <Button size="sm" onClick={addAffiliation} disabled={saving || !addEntityId}>
            {saving ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Plus className="h-4 w-4 mr-1" />}
            {t("uiQuestAffiliationsTab.sendRequest")}
          </Button>
        </div>

        {/* Les territoires ne sont pas des rattachements : ils se règlent avec le reste de la fiche. */}
        <p className="flex items-start gap-1.5 border-t border-border pt-3 text-xs text-muted-foreground">
          <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            {t("uiQuestAffiliationsTab.territoriesHint")}{" "}
            <Link to={`/quests/${questId}/settings?tab=general`} className="text-primary hover:underline">{t("uiQuestAffiliationsTab.territoriesLink")}</Link>
          </span>
        </p>
      </div>
    </div>
  );
}
