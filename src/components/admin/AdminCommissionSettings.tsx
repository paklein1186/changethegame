import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useUserRoles } from "@/lib/admin";
import { useToast } from "@/hooks/use-toast";
import { savePlatformCommissionSettings, simulatePlatformCommission } from "@/hooks/usePlatformCommission";
import {
  COMMISSION_MODES, DEFAULT_COMMISSION_SETTINGS, DISCOUNT_STACKINGS, draftToSettings, formatRate, parseCommissionSettings,
  settingsToDraft, validPercent, type CommissionDraft, type CommissionResult,
} from "@/lib/commissionCalc";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Calculator, Loader2, Percent, Save } from "lucide-react";

type Plan = { id: string; code: string; name: string; commission_discount_percentage: number | string | null };

/**
 * Commission de la plateforme : le réglage que lit platform_commission au paiement (lu par les admins, modifié
 * par les superadmins seulement) et un simulateur qui demande le calcul au serveur.
 */
export default function AdminCommissionSettings() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language?.startsWith("en") ? "en" : "fr";
  const qc = useQueryClient();
  const { toast } = useToast();
  const currentUser = useCurrentUser();
  const { isSuperAdmin } = useUserRoles(currentUser.id);

  const { data: saved, isLoading } = useQuery({
    queryKey: ["platform-commission-settings"],
    queryFn: async () => {
      const { data, error } = await (supabase.from("platform_commission_settings" as never) as unknown as {
        select: (c: string) => { maybeSingle: () => Promise<{ data: unknown; error: { message: string } | null }> };
      }).select("*").maybeSingle();
      if (error) throw new Error(error.message);
      return data ? { settings: parseCommissionSettings(data), updatedAt: (data as { updated_at?: string }).updated_at ?? null } : null;
    },
  });

  const { data: plans = [] } = useQuery({
    queryKey: ["admin-plans-commission"],
    queryFn: async () => {
      const { data } = await supabase
        .from("subscription_plans")
        .select("id, code, name, commission_discount_percentage")
        .order("monthly_price_amount");
      return (data ?? []) as unknown as Plan[];
    },
  });

  const [draft, setDraft] = useState<CommissionDraft>(settingsToDraft(DEFAULT_COMMISSION_SETTINGS));
  useEffect(() => { if (saved) setDraft(settingsToDraft(saved.settings)); }, [saved]);
  const settings = draftToSettings(draft);
  const dirty = !!saved && !!settings && JSON.stringify(settings) !== JSON.stringify(saved.settings);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (!settings) return;
    setSaving(true);
    try {
      await savePlatformCommissionSettings(settings);
      await qc.invalidateQueries({ queryKey: ["platform-commission-settings"] });
      qc.invalidateQueries({ queryKey: ["my-platform-commission"] });
      toast({ title: t("adminCommissionSettings.saved") });
    } catch (e) {
      toast({ title: t("adminCommissionSettings.saveFailed"), description: (e as Error).message, variant: "destructive" });
    } finally {
      setSaving(false);
      setConfirmOpen(false);
    }
  };

  // Simulateur : le calcul du serveur sur le brouillon affiché.
  const [amount, setAmount] = useState("1500");
  const [planCode, setPlanCode] = useState("");
  const plan = plans.find((p) => p.code === planCode) ?? plans.find((p) => Number(p.commission_discount_percentage) > 0) ?? null;
  const planDiscount = Number(plan?.commission_discount_percentage) || 0;
  const amountEuros = Number(amount.replace(",", ".")) || 0;
  const cases = useMemo(() => [
    { key: "none", plan: 0, member: false },
    { key: "plan", plan: planDiscount, member: false },
    { key: "member", plan: 0, member: true },
    { key: "both", plan: planDiscount, member: true },
  ], [planDiscount]);
  const { data: sims, isFetching: simulating, error: simError } = useQuery({
    queryKey: ["simulate-platform-commission", amountEuros, planDiscount, settings],
    enabled: !!settings && amountEuros > 0,
    queryFn: async () => Promise.all(cases.map((c) =>
      simulatePlatformCommission(amountEuros, { planDiscountPercent: c.plan, isMember: c.member, settings }))),
  });

  const money = (cents: number) => new Intl.NumberFormat(lang, { style: "currency", currency: "EUR" }).format(cents / 100);
  const pct = (n: number) => `${formatRate(n, lang)} %`;
  const field = (key: "flat_percent" | "member_discount_percent" | "floor_percent") => (
    <Input
      id={`commission-${key}`} inputMode="decimal" className="w-28" value={draft[key]} disabled={!isSuperAdmin}
      aria-invalid={validPercent(draft[key]) === null}
      onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))}
    />
  );
  const detail = (r: CommissionResult) => {
    if (r.mode === "tranches") return r.tranches.map((tr) => `${pct(tr.rate)} × ${money(tr.partCents)}`).join(" + ");
    if (r.mode === "palier" && r.tier) {
      return t("adminCommissionSettings.tierDetail", {
        rate: pct(r.tier.rate), min: money(r.tier.minAmount * 100),
        max: r.tier.maxAmount === null ? "∞" : money(r.tier.maxAmount * 100),
      });
    }
    return pct(r.baseRate);
  };

  if (isLoading) {
    return <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h2 className="font-display text-2xl font-bold flex items-center gap-2">
          <Percent className="h-6 w-6 text-primary" /> {t("adminCommissionSettings.title")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("adminCommissionSettings.intro")}</p>
        {!isSuperAdmin && <p className="text-sm text-muted-foreground">{t("adminCommissionSettings.readOnly")}</p>}
        {!saved && <p className="text-sm text-destructive">{t("adminCommissionSettings.missing")}</p>}
      </div>

      <Card className="p-5 space-y-5">
        <div className="space-y-2">
          <Label>{t("adminCommissionSettings.mode")}</Label>
          <div className="flex flex-wrap gap-2">
            {COMMISSION_MODES.map((m) => (
              <Button key={m} type="button" size="sm" variant={draft.commission_mode === m ? "default" : "outline"}
                disabled={!isSuperAdmin} onClick={() => setDraft((d) => ({ ...d, commission_mode: m }))}>
                {t(`adminCommissionSettings.mode_${m}`)}
              </Button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">{t(`adminCommissionSettings.mode_${draft.commission_mode}_help`)}</p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="commission-flat_percent">{t("adminCommissionSettings.flatPercent")}</Label>
            {field("flat_percent")}
          </div>
          <div className="space-y-1">
            <Label htmlFor="commission-floor_percent">{t("adminCommissionSettings.floorPercent")}</Label>
            {field("floor_percent")}
            <p className="text-xs text-muted-foreground">{t("adminCommissionSettings.floorHelp")}</p>
          </div>
          <div className="space-y-1">
            <Label htmlFor="commission-member_discount_percent">{t("adminCommissionSettings.memberDiscount")}</Label>
            {field("member_discount_percent")}
            <p className="text-xs text-muted-foreground">{t("adminCommissionSettings.memberHelp")}</p>
          </div>
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Switch id="commission-plan" checked={draft.apply_plan_discount} disabled={!isSuperAdmin}
                onCheckedChange={(v) => setDraft((d) => ({ ...d, apply_plan_discount: v }))} />
              <Label htmlFor="commission-plan">{t("adminCommissionSettings.applyPlanDiscount")}</Label>
            </div>
            <p className="text-xs text-muted-foreground">{t("adminCommissionSettings.planHelp")}</p>
          </div>
        </div>

        <div className="space-y-2">
          <Label>{t("adminCommissionSettings.stacking")}</Label>
          <div className="flex flex-wrap gap-2">
            {DISCOUNT_STACKINGS.map((s) => (
              <Button key={s} type="button" size="sm" variant={draft.discount_stacking === s ? "default" : "outline"}
                disabled={!isSuperAdmin} onClick={() => setDraft((d) => ({ ...d, discount_stacking: s }))}>
                {t(`adminCommissionSettings.stacking_${s}`)}
              </Button>
            ))}
          </div>
        </div>

        {!settings && <p className="text-sm text-destructive">{t("adminCommissionSettings.invalid")}</p>}

        {isSuperAdmin && (
          <div className="flex items-center gap-3">
            <Button onClick={() => setConfirmOpen(true)} disabled={!dirty || saving}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Save className="h-4 w-4 mr-1" />}
              {t("adminCommissionSettings.save")}
            </Button>
            {dirty && (
              <Button variant="ghost" onClick={() => saved && setDraft(settingsToDraft(saved.settings))}>
                {t("adminCommissionSettings.reset")}
              </Button>
            )}
          </div>
        )}
      </Card>

      <Card className="p-5 space-y-4">
        <h3 className="font-semibold text-sm flex items-center gap-2">
          <Calculator className="h-4 w-4 text-primary" /> {t("adminCommissionSettings.simulator")}
        </h3>
        <p className="text-xs text-muted-foreground">
          {dirty ? t("adminCommissionSettings.simulatorDraft") : t("adminCommissionSettings.simulatorSaved")}
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <Label htmlFor="commission-sim-amount">{t("adminCommissionSettings.amount")}</Label>
            <Input id="commission-sim-amount" inputMode="decimal" className="w-32" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="commission-sim-plan">{t("adminCommissionSettings.plan")}</Label>
            <select id="commission-sim-plan" value={plan?.code ?? ""} onChange={(e) => setPlanCode(e.target.value)}
              className="rounded-md border border-input bg-background px-3 py-2 text-sm">
              {plans.map((p) => (
                <option key={p.code} value={p.code}>{p.name} (-{formatRate(Number(p.commission_discount_percentage) || 0, lang)} %)</option>
              ))}
            </select>
          </div>
          {simulating && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground mb-3" />}
        </div>
        {simError && <p className="text-sm text-destructive">{(simError as Error).message}</p>}
        {sims && (
          <div className="rounded-lg border border-border overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50">
                <tr>
                  <th className="text-left p-3 font-medium">{t("adminCommissionSettings.case")}</th>
                  <th className="text-left p-3 font-medium">{t("adminCommissionSettings.detail")}</th>
                  <th className="text-right p-3 font-medium">{t("adminCommissionSettings.rate")}</th>
                  <th className="text-right p-3 font-medium">{t("adminCommissionSettings.commission")}</th>
                  <th className="text-right p-3 font-medium">{t("adminCommissionSettings.payout")}</th>
                </tr>
              </thead>
              <tbody>
                {cases.map((c, i) => {
                  const r = sims[i];
                  if (!r) return null;
                  return (
                    <tr key={c.key} className="border-t border-border">
                      <td className="p-3">{t(`adminCommissionSettings.case_${c.key}`)}</td>
                      <td className="p-3 text-muted-foreground text-xs">
                        {detail(r)}
                        {r.floorApplied ? ` · ${t("adminCommissionSettings.floorApplied")}` : ""}
                      </td>
                      <td className="p-3 text-right font-mono">{pct(r.rate)}</td>
                      <td className="p-3 text-right font-mono">{money(r.feeCents)}</td>
                      <td className="p-3 text-right font-mono">{money(r.amountCents - r.feeCents)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("adminCommissionSettings.confirmTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("adminCommissionSettings.confirmBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("adminCommissionSettings.cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={save} disabled={saving}>{t("adminCommissionSettings.confirm")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
