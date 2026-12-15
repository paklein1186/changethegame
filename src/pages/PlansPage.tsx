import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { motion } from "framer-motion";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, Building2, Check, CheckCircle, Crown, ExternalLink, Loader2, Sparkles, Zap } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { PageShell } from "@/components/PageShell";
import { StructureSeatsCard } from "@/components/plans/StructureSeatsCard";
import { usePlanLimits } from "@/hooks/usePlanLimits";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { callFunction } from "@/lib/callFunction";
import {
  OFFERED_PLAN_CODES, planFeatures, planNameKey, planPrice, visiblePlans, yearlyFreeMonths, type BillingInterval, type PlanRow, type StructurePayer,
} from "@/lib/subscriptionPlans";


const PLAN_ICONS: Record<string, typeof Crown> = { FREE: Crown, PRO: Sparkles, STRUCTURE: Building2, TERRITORY_BUILDER: Zap };
const euros = (n: number, lang: string) =>
  new Intl.NumberFormat(lang, { style: "currency", currency: "EUR", maximumFractionDigits: Number.isInteger(n) ? 0 : 2 }).format(n);

/**
 * Les plans (décisions de PA du 2026-12-15) : base gratuite, Pro, Structure (par siège, pour une organisation ou une
 * guilde) et Territoire, au mois ou à l'année. Le prix affiché vient de la base ; create-checkout le recalcule et
 * applique la remise sociétaire lui-même. Atteinte depuis « Mon espace » › Portefeuille.
 */
export default function PlansPage() {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [searchParams] = useSearchParams();
  const limits = usePlanLimits();
  const usage = limits.usage;
  const [interval, setBillingInterval] = useState<BillingInterval>("month");
  const [seats, setSeats] = useState(3);
  const [payerKey, setPayerKey] = useState("");
  const [checkoutLoading, setCheckoutLoading] = useState<string | null>(null);
  const [portalLoading, setPortalLoading] = useState(false);
  const success = searchParams.get("success") === "true";
  const lang = i18n.language?.startsWith("en") ? "en-GB" : "fr-FR";

  const { data: plans = [], isLoading } = useQuery({
    queryKey: ["subscription-plans"],
    queryFn: async () => {
      const { data, error } = await supabase.from("subscription_plans").select("*");
      if (error) throw error;
      return (data ?? []) as unknown as PlanRow[];
    },
  });

  const { data: payers = [] } = useQuery({
    queryKey: ["my-structure-payers"],
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase.rpc as any)("my_structure_payers");
      if (error) throw error;
      return (data ?? []) as StructurePayer[];
    },
  });

  useEffect(() => {
    if (!success) return;
    limits.refresh();
    qc.invalidateQueries({ queryKey: ["my-structure-payers"] });
    toast({ title: t("plansOffer.updated") });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [success]);

  const currentCode = usage?.plan.code ?? null;
  const shown = useMemo(() => visiblePlans(plans, currentCode), [plans, currentCode]);
  const freeMonths = Math.max(0, ...shown.map(yearlyFreeMonths));
  const payersToBuy = payers.filter((p) => !p.subscription_id);
  const payer = payersToBuy.find((p) => `${p.entity_type}:${p.entity_id}` === payerKey) ?? payersToBuy[0] ?? null;
  const subscribedPayers = payers.filter((p) => p.subscription_id);
  const hasOwnPaidPlan = usage?.source === "own" && currentCode !== "FREE";
  const isMember = limits.isCooperativeMember;

  const planName = (p: Pick<PlanRow, "code" | "name">) => {
    const key = planNameKey(p.code);
    return key ? t(key) : p.name;
  };

  const subscribe = async (plan: PlanRow) => {
    setCheckoutLoading(plan.code);
    try {
      const structure = plan.code === "STRUCTURE";
      const { data, error } = await callFunction<{ url: string }>("create-checkout", {
        mode: "subscription",
        planCode: plan.code,
        interval,
        ...(structure && payer ? { seats, payerType: payer.entity_type, payerId: payer.entity_id } : {}),
      });
      if (error) {
        toast({ title: t("plansOffer.error"), description: t(`plansOffer.errors.${error.code ?? "unknown"}`, { defaultValue: t("plansOffer.errors.unknown") }), variant: "destructive" });
        return;
      }
      if (data?.url) window.open(data.url, "_blank");
    } finally {
      setCheckoutLoading(null);
    }
  };

  const manage = async () => {
    setPortalLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("customer-portal");
      if (error) throw error;
      if (data?.url) window.open(data.url, "_blank");
    } catch {
      toast({ title: t("plansOffer.error"), description: t("plansOffer.errors.unknown"), variant: "destructive" });
    } finally {
      setPortalLoading(false);
    }
  };

  return (
    <PageShell>
      <div className="max-w-6xl mx-auto">
        <Button variant="ghost" size="sm" asChild className="mb-4">
          <Link to="/work?tab=wallet"><ArrowLeft className="h-4 w-4 mr-1" /> {t("plansOffer.back")}</Link>
        </Button>

        {success && (
          <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="rounded-lg border border-success/30 bg-success/5 p-4 mb-6 flex items-center gap-3">
            <CheckCircle className="h-5 w-5 text-success" />
            <p className="text-sm font-medium">{t("plansOffer.updatedLong")}</p>
          </motion.div>
        )}

        <div className="text-center mb-6">
          <h1 className="font-display text-3xl font-bold mb-2">{t("plansOffer.title")}</h1>
          <p className="text-muted-foreground max-w-xl mx-auto">{t("plansOffer.subtitle")}</p>
        </div>

        <div className="flex flex-col items-center gap-2 mb-8">
          <ToggleGroup type="single" value={interval} onValueChange={(v) => v && setBillingInterval(v as BillingInterval)} className="rounded-lg border border-border p-1">
            <ToggleGroupItem value="month" className="px-4">{t("plansOffer.monthly")}</ToggleGroupItem>
            <ToggleGroupItem value="year" className="px-4">
              {t("plansOffer.yearly")}
              {freeMonths > 0 && <Badge variant="secondary" className="ml-2 text-[10px]">{t("plansOffer.freeMonths", { count: freeMonths })}</Badge>}
            </ToggleGroupItem>
          </ToggleGroup>
          {isMember && <p className="text-xs text-primary">{t("plansOffer.memberNote")}</p>}
        </div>

        {usage?.source === "seat" && (
          <p className="text-sm text-center text-muted-foreground mb-6">
            {t("plansOffer.viaSeat", { name: usage.seat_entity?.name ?? "" })}
          </p>
        )}

        {isLoading ? (
          <div className="flex justify-center py-16"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>
        ) : (
          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
            {shown.map((plan, i) => {
              const Icon = PLAN_ICONS[plan.code] ?? Crown;
              const isCurrent = currentCode === plan.code;
              const offered = (OFFERED_PLAN_CODES as readonly string[]).includes(plan.code);
              const structure = plan.code === "STRUCTURE";
              const price = planPrice(plan, interval, structure ? seats : 1);
              const memberPrice = structure ? !!payer?.holds_shares : isMember;
              return (
                <motion.div
                  key={plan.id}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.06 }}
                  className={`rounded-xl border-2 bg-card p-5 relative flex flex-col ${isCurrent ? "border-primary shadow-lg" : plan.code === "PRO" ? "border-primary/40" : "border-border"}`}
                >
                  {isCurrent && (
                    <Badge className="absolute -top-3 left-1/2 -translate-x-1/2 bg-primary text-primary-foreground">{t("plansOffer.yourPlan")}</Badge>
                  )}
                  <div className="text-center mb-3 pt-2">
                    <Icon className="h-7 w-7 mx-auto mb-1.5 text-primary" />
                    <h3 className="font-display text-lg font-bold">{planName(plan)}</h3>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {offered ? t(`plansOffer.pitch.${plan.code}`) : t("plansOffer.legacy", { date: usage?.valid_until ? new Date(usage.valid_until).toLocaleDateString(lang) : "—" })}
                    </p>
                  </div>

                  <div className="text-center mb-4 min-h-[4.5rem]">
                    {!price ? (
                      <span className="text-2xl font-bold">{t("plansOffer.free")}</span>
                    ) : (
                      <>
                        <div>
                          {memberPrice && price.discountPercent > 0 && (
                            <span className="text-sm text-muted-foreground line-through mr-2">{euros(structure ? price.unit : price.total, lang)}</span>
                          )}
                          <span className="text-2xl font-bold">
                            {euros(memberPrice ? (structure ? price.unit * (1 - price.discountPercent / 100) : price.memberTotal) : (structure ? price.unit : price.total), lang)}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {structure ? t(`plansOffer.perSeat.${interval}`) : t(`plansOffer.per.${interval}`)}
                          </span>
                        </div>
                        {memberPrice && price.discountPercent > 0 && (
                          <Badge variant="outline" className="mt-1 text-[10px] border-primary/40 text-primary">
                            {t("plansOffer.memberPrice", { percent: price.discountPercent })}
                          </Badge>
                        )}
                        {structure && (
                          <p className="text-xs text-muted-foreground mt-1">
                            {t("plansOffer.structureTotal", {
                              count: price.quantity,
                              total: euros(memberPrice ? price.memberTotal : price.total, lang),
                              period: t(`plansOffer.periodWord.${interval}`),
                            })}
                          </p>
                        )}
                      </>
                    )}
                  </div>

                  <ul className="space-y-1.5 mb-4 flex-1 text-sm">
                    {planFeatures(plan).map((f) => (
                      <li key={f.key} className={`flex items-start gap-2 ${f.highlight ? "text-primary font-medium" : ""}`}>
                        <Check className="h-3.5 w-3.5 text-primary shrink-0 mt-0.5" />
                        <span>{t(`plansOffer.features.${f.key}`, f.values)}</span>
                      </li>
                    ))}
                  </ul>

                  {structure && !isCurrent && (
                    <div className="space-y-2 mb-3">
                      {payersToBuy.length === 0 ? (
                        <p className="text-xs text-muted-foreground">{t("plansOffer.noPayer")}</p>
                      ) : (
                        <>
                          <label className="text-xs font-medium block">{t("plansOffer.payer")}</label>
                          <Select value={payer ? `${payer.entity_type}:${payer.entity_id}` : ""} onValueChange={setPayerKey}>
                            <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              {payersToBuy.map((p) => (
                                <SelectItem key={`${p.entity_type}:${p.entity_id}`} value={`${p.entity_type}:${p.entity_id}`}>
                                  {p.name} · {t(`plansOffer.entityType.${p.entity_type}`)}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <label className="text-xs font-medium block">{t("plansOffer.seats")}</label>
                          <Input
                            type="number"
                            min={plan.min_seats ?? 3}
                            max={500}
                            value={seats}
                            onChange={(e) => setSeats(Math.max(plan.min_seats ?? 3, Math.min(500, Math.floor(Number(e.target.value) || 0))))}
                            className="h-8 text-xs"
                          />
                        </>
                      )}
                    </div>
                  )}

                  {plan.code === "FREE" ? (
                    <Button variant="outline" className="w-full" size="sm" disabled>
                      {isCurrent ? t("plansOffer.currentPlan") : t("plansOffer.included")}
                    </Button>
                  ) : isCurrent && usage?.has_stripe_subscription ? (
                    <Button variant="outline" className="w-full" size="sm" onClick={manage} disabled={portalLoading}>
                      {portalLoading ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <ExternalLink className="h-4 w-4 mr-1" />}
                      {t("plansOffer.manage")}
                    </Button>
                  ) : !offered || isCurrent ? (
                    <Button variant="outline" className="w-full" size="sm" disabled>{t("plansOffer.currentPlan")}</Button>
                  ) : !structure && hasOwnPaidPlan ? (
                    <Button variant="outline" className="w-full" size="sm" onClick={manage} disabled={portalLoading}>
                      <ExternalLink className="h-4 w-4 mr-1" /> {t("plansOffer.changeViaPortal")}
                    </Button>
                  ) : (
                    <Button
                      className="w-full"
                      size="sm"
                      onClick={() => subscribe(plan)}
                      disabled={!!checkoutLoading || (structure && !payer) || (!structure && usage?.source === "seat")}
                    >
                      {checkoutLoading === plan.code ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Zap className="h-4 w-4 mr-1" />}
                      {structure ? t("plansOffer.subscribeStructure") : t("plansOffer.subscribe")}
                    </Button>
                  )}
                </motion.div>
              );
            })}
          </div>
        )}

        {subscribedPayers.length > 0 && (
          <section className="mt-10 space-y-4">
            <h2 className="font-display text-xl font-bold">{t("plansOffer.seatsTitle")}</h2>
            {subscribedPayers.map((p) => (
              <StructureSeatsCard key={p.subscription_id} payer={p} onChange={() => { limits.refresh(); qc.invalidateQueries({ queryKey: ["my-structure-payers"] }); }} />
            ))}
          </section>
        )}

        <div className="mt-10 text-center text-sm text-muted-foreground space-y-1">
          <p>{t("plansOffer.extrasNote")}</p>
          <p>
            {t("plansOffer.needCredits")} <Link to="/me/credits" className="text-primary hover:underline">{t("plansOffer.buyCredits")}</Link>
          </p>
          <p className="text-xs">{t("plansOffer.noMemberDiscountOnCredits")}</p>
        </div>
      </div>
    </PageShell>
  );
}
