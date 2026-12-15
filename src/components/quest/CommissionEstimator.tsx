import { useTranslation } from "react-i18next";
import { useMyPlatformCommission } from "@/hooks/usePlatformCommission";
import { commissionSplit, formatRate } from "@/lib/commissionCalc";
import { Badge } from "@/components/ui/badge";
import { TrendingDown, Info } from "lucide-react";

interface CommissionEstimatorProps {
  budgetMin: string;
  budgetMax: string;
  compact?: boolean;
}

/**
 * Aperçu de la commission : la réponse du serveur (my_platform_commission), le même calcul que celui des
 * paiements, jamais un barème recalculé ici.
 */
export function CommissionEstimator({ budgetMin, budgetMax, compact }: CommissionEstimatorProps) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language?.startsWith("en") ? "en" : "fr";
  const min = Number(budgetMin) || 0;
  const max = Number(budgetMax) || min;
  const hasRange = max > min;

  const { data: resMin } = useMyPlatformCommission(min, "EUR", min > 0);
  const { data: resMax } = useMyPlatformCommission(max, "EUR", hasRange);

  if (!min && !max) return null;
  const first = resMin ?? resMax;
  if (!first) return null;

  const splitMin = commissionSplit(min, resMin ?? null);
  const splitMax = hasRange ? commissionSplit(max, resMax ?? null) : null;
  const money = (n: number) => new Intl.NumberFormat(lang, { style: "currency", currency: "EUR" }).format(n);
  const range = (a: number | undefined, b: number | undefined) =>
    a === undefined ? "" : b === undefined || b === a ? money(a) : `${money(a)} – ${money(b)}`;
  const rateRange = (a: number | undefined, b: number | undefined) =>
    a === undefined ? "" : b === undefined || b === a ? `${formatRate(a, lang)} %` : `${formatRate(a, lang)} – ${formatRate(b, lang)} %`;

  const finalRates = rateRange(resMin?.rate, resMax?.rate);
  const baseRates = rateRange(resMin?.baseRate, resMax?.baseRate);

  if (compact) {
    return (
      <div className="rounded-lg border border-border bg-muted/30 p-3 text-sm space-y-1">
        <div className="flex items-center gap-2">
          <TrendingDown className="h-4 w-4 text-primary shrink-0" />
          <span className="font-medium">{t("uiCommissionEstimator.commission")} {finalRates}</span>
        </div>
        {splitMin && (
          <p className="text-xs text-muted-foreground">
            {t("uiCommissionEstimator.estimatedPayout")} {range(splitMin.payout, splitMax?.payout)}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-border bg-card p-4 space-y-3">
      <h4 className="text-sm font-semibold flex items-center gap-2">
        <TrendingDown className="h-4 w-4 text-primary" /> {t("uiCommissionEstimator.commissionPreview")}
      </h4>

      <div className="grid gap-2 text-sm">
        <div className="flex items-center justify-between">
          <span className="text-muted-foreground">{t("uiCommissionEstimator.baseCommission")}</span>
          <span className="font-medium">{baseRates}</span>
        </div>

        {first.planDiscountPercent > 0 && (
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">{t("uiCommissionEstimator.planDiscount")}</span>
            <Badge variant="secondary" className="text-[10px]">-{formatRate(first.planDiscountPercent, lang)} %</Badge>
          </div>
        )}

        {first.memberDiscountPercent > 0 && (
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">{t("uiCommissionEstimator.memberDiscount")}</span>
            <Badge variant="secondary" className="text-[10px]">-{formatRate(first.memberDiscountPercent, lang)} %</Badge>
          </div>
        )}

        {(resMin?.floorApplied || resMax?.floorApplied) && (
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">{t("uiCommissionEstimator.floorApplied")}</span>
            <span className="font-medium">{formatRate(first.floorPercent, lang)} %</span>
          </div>
        )}

        <div className="flex items-center justify-between border-t border-border pt-2">
          <span className="font-semibold">{t("uiCommissionEstimator.finalCommission")}</span>
          <span className="font-bold text-primary">{finalRates}</span>
        </div>
      </div>

      {splitMin && (
        <div className="rounded-md bg-primary/5 border border-primary/20 p-3">
          <p className="text-xs text-muted-foreground font-medium mb-1">{t("uiCommissionEstimator.estimatedPayoutToCollaborator")}</p>
          <p className="text-lg font-bold">{range(splitMin.payout, splitMax?.payout)}</p>
          <p className="text-[10px] text-muted-foreground mt-1">
            {t("uiCommissionEstimator.commission")} {range(splitMin.commission, splitMax?.commission)}
          </p>
        </div>
      )}

      <p className="text-[10px] text-muted-foreground flex items-center gap-1">
        <Info className="h-3 w-3" /> {t("uiCommissionEstimator.commissionIsCalculatedOnTheAccepted")}
      </p>
    </div>
  );
}
