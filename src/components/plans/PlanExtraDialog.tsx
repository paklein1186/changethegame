import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { AlertTriangle, ArrowRight, Loader2 } from "lucide-react";
import { CurrencyIcon } from "@/components/CurrencyIcon";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { usePlanLimits, type BuyExtraResult } from "@/hooks/usePlanLimits";
import { kindState, planLimitErrorKind, type PlanExtraKind } from "@/lib/subscriptionPlans";

interface PlanExtraDialogProps {
  kind: PlanExtraKind;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  cost: number;
  balance: number;
  /** Achète le droit (vrai débit en base) ; la création reprend ensuite. */
  onConfirm: () => Promise<BuyExtraResult>;
}

/** Une création au-delà du plan : payer en crédits (la base débite), ou voir les plans. */
export function PlanExtraDialog({ kind, open, onOpenChange, cost, balance, onConfirm }: PlanExtraDialogProps) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<"insufficient_credits" | "error" | null>(null);
  const short = balance < cost || failure === "insufficient_credits";

  const confirm = async () => {
    setBusy(true);
    setFailure(null);
    try {
      const result = await onConfirm();
      if ("reason" in result) setFailure(result.reason);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) setFailure(null); onOpenChange(o); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {short ? <AlertTriangle className="h-5 w-5 text-warning" /> : <CurrencyIcon currency="credits" className="h-5 w-5" />}
            {t("planExtra.title")}
          </DialogTitle>
          <DialogDescription>{t(`planExtra.limit.${kind}`)}</DialogDescription>
        </DialogHeader>

        <div className="rounded-lg border border-border bg-muted/50 p-4 text-center space-y-1">
          <p className="text-sm">{t("planExtra.cost", { count: cost })}</p>
          <p className="text-xs text-muted-foreground">{t("planExtra.balance", { count: balance })}</p>
        </div>
        {short && <p className="text-sm text-muted-foreground">{t("planExtra.notEnough")}</p>}
        {failure === "error" && <p className="text-sm text-destructive">{t("planExtra.failed")}</p>}

        <DialogFooter className="flex-col sm:flex-row gap-2">
          <Button variant="outline" asChild>
            <Link to="/plans">{t("planExtra.seePlans")} <ArrowRight className="h-3.5 w-3.5 ml-1" /></Link>
          </Button>
          {short ? (
            <Button asChild>
              <Link to="/me/credits"><CurrencyIcon currency="credits" className="h-4 w-4 mr-1" /> {t("planExtra.buyCredits")}</Link>
            </Button>
          ) : (
            <Button onClick={confirm} disabled={busy}>
              {busy ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <CurrencyIcon currency="credits" className="h-4 w-4 mr-1" />}
              {t("planExtra.pay", { count: cost })}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Garde d'une création limitée par le plan. `guard(run)` lance la création, ou demande d'abord de payer quand le plan
 * est atteint ; `handleError(error, retry)` reconnaît le refus de la base (`plan_limit_reached`) et propose la même
 * chose. Le paiement passe par `buy_plan_extra` ; la base consomme le droit à la création suivante.
 */
export function usePlanExtraGate(kind: PlanExtraKind, { lazy = false }: { lazy?: boolean } = {}) {
  // lazy : rien n'est lu tant que la base n'a pas refusé une création (listes, assistants toujours montés).
  const limits = usePlanLimits({ enabled: !lazy });
  const [pending, setPending] = useState<null | (() => unknown)>(null);
  const state = kindState(limits.usage, kind);
  const reached = !limits.usage?.is_superadmin && state.reached;
  const cost = state.cost || (kind === "quest" ? limits.extraQuestCost : kind === "guild" ? limits.extraGuildCost : limits.extraCourseCost);

  const guard = (run: () => unknown) => {
    if (reached) setPending(() => run);
    else run();
  };

  const handleError = (error: unknown, retry: () => unknown): boolean => {
    if (!planLimitErrorKind(error)) return false;
    // Solde et coût relus avant d'ouvrir la demande.
    void limits.refresh().finally(() => setPending(() => retry));
    return true;
  };

  const dialog = (
    <PlanExtraDialog
      kind={kind}
      open={!!pending}
      onOpenChange={(o) => { if (!o) setPending(null); }}
      cost={cost}
      balance={limits.userCredits}
      onConfirm={async () => {
        const result = await limits.buyExtra(kind);
        if (result.ok) {
          const run = pending;
          setPending(null);
          await run?.();
        }
        return result;
      }}
    />
  );

  return { guard, handleError, dialog, reached, remaining: state.remaining, cost, limits };
}
