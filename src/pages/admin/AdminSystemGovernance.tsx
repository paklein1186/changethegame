import { useTranslation } from "react-i18next";
import { attachEmails } from "@/lib/profileEmails";
import { SHARE_CLASSES } from "@/lib/colleges";
import { useState, useEffect } from "react";
import { Star, Crown, Users, Download, Settings } from "lucide-react";
import { GovernanceTab } from "./tabs/ContentTabs";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";

function CooperativeSettings() {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();

  const { data: settings = [] } = useQuery({
    queryKey: ["admin-coop-settings"],
    queryFn: async () => {
      const { data } = await supabase.from("cooperative_settings").select("*").order("key");
      return data ?? [];
    },
  });

  const getSetting = (key: string): any => {
    const found = settings.find((s: any) => s.key === key);
    return found?.value as any;
  };

  const updateSetting = async (key: string, value: any) => {
    await supabase.from("cooperative_settings").update({ value, updated_at: new Date().toISOString() }).eq("key", key);
    qc.invalidateQueries({ queryKey: ["admin-coop-settings"] });
    toast({ title: t("uiAdminSystemGovernance.settingUpdated") });
  };

  const sharePrice = getSetting("share_price")?.amount ?? 10;
  const classAEnabled = getSetting("class_a_enabled")?.enabled !== false;
  const classBEnabled = getSetting("class_b_enabled")?.enabled !== false;

  const rawRate = getSetting("coins_eur_rate");
  const coinsRate = typeof rawRate === "string" ? rawRate : typeof rawRate === "number" ? String(rawRate) : "0.04";
  const [editRate, setEditRate] = useState(coinsRate);
  useEffect(() => { setEditRate(coinsRate); }, [coinsRate]);

  const handleSaveRate = async () => {
    await supabase.from("cooperative_settings").update({ value: editRate, updated_at: new Date().toISOString() }).eq("key", "coins_eur_rate");
    qc.invalidateQueries({ queryKey: ["admin-coop-settings"] });
    qc.invalidateQueries({ queryKey: ["coins-eur-rate"] });
    toast({ title: t("uiAdminSystemGovernance.coinsRateUpdated") });
  };

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-warning/30 bg-warning/5 p-4 flex items-start gap-3">
        <span className="text-warning-foreground text-lg">⚠️</span>
        <div>
          <p className="text-sm font-semibold text-foreground">{t("uiAdminSystemGovernance.alphaPhase")}</p>
          <p className="text-sm text-muted-foreground">{t("uiAdminSystemGovernance.shareholdingSettingsAreProvisionalAndWill")}</p>
        </div>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">{t("uiAdminSystemGovernance.sharePrice")}</CardTitle>
          </CardHeader>
          <CardContent>
            <Input
              type="number"
              defaultValue={sharePrice}
              onBlur={(e) => updateSetting("share_price", { amount: Number(e.target.value), currency: "EUR" })}
              className="w-24"
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">{t("uiAdminSystemGovernance.classAShares")}</CardTitle>
          </CardHeader>
          <CardContent className="flex items-center gap-2">
            <Switch checked={classAEnabled} onCheckedChange={(v) => updateSetting("class_a_enabled", { enabled: v })} />
            <span className="text-sm text-muted-foreground">{classAEnabled ? t("uiAdminSystemGovernance.enabled") : t("uiAdminSystemGovernance.disabled")}</span>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">{t("uiAdminSystemGovernance.classBShares")}</CardTitle>
          </CardHeader>
          <CardContent className="flex items-center gap-2">
            <Switch checked={classBEnabled} onCheckedChange={(v) => updateSetting("class_b_enabled", { enabled: v })} />
            <span className="text-sm text-muted-foreground">{classBEnabled ? t("uiAdminSystemGovernance.enabled") : t("uiAdminSystemGovernance.disabled")}</span>
          </CardContent>
        </Card>
      </div>

      {/* Coins ← → € Rate */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium">{t("uiAdminSystemGovernance.coinsConversionRate")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-xs text-muted-foreground">
            {t("uiAdminSystemGovernance.current1Coin")}{coinsRate} · {Math.round(1 / parseFloat(coinsRate || "0.04"))} {t("uiAdminSystemGovernance.coinsPer1")}
          </p>
          <div className="flex items-center gap-3">
            <Input
              type="number"
              step="0.001"
              min="0.001"
              value={editRate}
              onChange={(e) => setEditRate(e.target.value)}
              className="w-32"
            />
            <span className="text-xs text-muted-foreground">
              {t("uiAdminSystemGovernance.perCoin")} {Math.round(1 / parseFloat(editRate || "0.04"))} {t("uiAdminSystemGovernance.coins")}
            </span>
            <Button size="sm" onClick={handleSaveRate}>{t("uiAdminSystemGovernance.save")}</Button>
          </div>
          <p className="text-[11px] text-destructive/80">
            {t("uiAdminSystemGovernance.changingThisRateAffectsAllPending")}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium">{t("uiAdminSystemGovernance.votingWeightFormulas")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p><strong>{t("uiAdminSystemGovernance.classA")}</strong> {t("uiAdminSystemGovernance.votes", { count: SHARE_CLASSES.A.votes })}</p>
          <p><strong>{t("uiAdminSystemGovernance.classC")}</strong> {t("uiAdminSystemGovernance.votes", { count: SHARE_CLASSES.C.votes })}</p>
          <p><strong>{t("uiAdminSystemGovernance.classB")}</strong> {t("uiAdminSystemGovernance.votes", { count: SHARE_CLASSES.B.votes })}</p>
          <p className="text-xs text-muted-foreground">{t("uiAdminSystemGovernance.oneVotePerPersonNote")}</p>
        </CardContent>
      </Card>
    </div>
  );
}

function ShareholdersList() {
  const { t } = useTranslation();
  const { data: shareholders = [] } = useQuery({
    queryKey: ["admin-shareholders"],
    queryFn: async () => {
      const { data } = await supabase
        .from("profiles")
        .select("user_id, name, total_shares_a, total_shares_b, governance_weight, is_cooperative_member")
        .eq("is_cooperative_member", true)
        .order("governance_weight", { ascending: false });
      return attachEmails(data);
    },
  });

  const exportCSV = () => {
    const headers = ["Name", "Email", "Class A", "Class B", "Weight"];
    const rows = shareholders.map((s: any) => [s.name, s.email, s.total_shares_a, s.total_shares_b, Number(s.governance_weight)]);
    const csv = [headers, ...rows].map((r) => r.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "shareholders.csv"; a.click();
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">{shareholders.length} {t("uiAdminSystemGovernance.shareholderS")}</p>
        <Button variant="outline" size="sm" onClick={exportCSV}>
          <Download className="h-4 w-4 mr-2" /> {t("uiAdminSystemGovernance.exportCsv")}
        </Button>
      </div>
      <div className="rounded-xl border border-border overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("uiAdminSystemGovernance.name")}</TableHead>
              <TableHead>{t("uiAdminSystemGovernance.email")}</TableHead>
              <TableHead className="text-right">{t("uiAdminSystemGovernance.classA2")}</TableHead>
              <TableHead className="text-right">{t("uiAdminSystemGovernance.classB2")}</TableHead>
              <TableHead className="text-right">{t("uiAdminSystemGovernance.weight")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shareholders.map((s: any) => (
              <TableRow key={s.user_id}>
                <TableCell className="font-medium">{s.name}</TableCell>
                <TableCell className="text-muted-foreground text-sm">{s.email}</TableCell>
                <TableCell className="text-right">{s.total_shares_a}</TableCell>
                <TableCell className="text-right">{s.total_shares_b}</TableCell>
                <TableCell className="text-right font-mono">{Number(s.governance_weight)}</TableCell>
              </TableRow>
            ))}
            {shareholders.length === 0 && (
              <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground py-8">{t("uiAdminSystemGovernance.noShareholdersYet")}</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

export default function AdminSystemGovernance() {
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <h2 className="font-display text-2xl font-bold flex items-center gap-2">
        <Star className="h-6 w-6 text-primary" /> {t("uiAdminSystemGovernance.governanceFeaturedContent")}
      </h2>

      <Tabs defaultValue="governance">
        <TabsList>
          <TabsTrigger value="governance"><Star className="h-4 w-4 mr-1" /> {t("uiAdminSystemGovernance.featuredContent")}</TabsTrigger>
          <TabsTrigger value="cooperative"><Crown className="h-4 w-4 mr-1" /> {t("uiAdminSystemGovernance.cooperativeSettings")}</TabsTrigger>
          <TabsTrigger value="shareholders"><Users className="h-4 w-4 mr-1" /> {t("uiAdminSystemGovernance.shareholders")}</TabsTrigger>
        </TabsList>

        <TabsContent value="governance" className="mt-4">
          <GovernanceTab />
        </TabsContent>

        <TabsContent value="cooperative" className="mt-4">
          <CooperativeSettings />
        </TabsContent>

        <TabsContent value="shareholders" className="mt-4">
          <ShareholdersList />
        </TabsContent>
      </Tabs>
    </div>
  );
}
