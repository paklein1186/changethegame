import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { ExternalLink, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { MembershipTransferButton, orderMoney } from "@/components/guild/MembershipTransfer";
import { callFunction } from "@/lib/callFunction";

/**
 * Stripe refuse de s'afficher dans une iframe (aperçus Lovable, intégrations) : page entière, sinon nouvel onglet.
 * L'appelant garde un lien cliquable si le navigateur bloque les deux.
 */
export function openStripePage(url: string) {
  if (window.top === window.self) { window.location.assign(url); return; }
  try {
    window.top!.location.href = url;
  } catch {
    // Navigation de la fenêtre parente interdite.
    window.open(url, "_blank", "noopener");
  }
}

/**
 * Payer une formule : code solidaire, choix explicite du renouvellement, carte, ou virement si la formule le permet.
 * `once` : paiement unique (prolonger avant la fin), sans renouvellement possible.
 * `choice` : ce qui est demandé au serveur (guild_id, plan_code, sièges…), qui recalcule toujours le montant.
 */
export function MembershipPayment({ plan, choice, total, returnUrl, disabled = false, once = false, after = null }: {
  plan: { billing_interval: string; transfer_allowed?: boolean } | null;
  choice: { guild_id: string; plan_code?: string } & Record<string, unknown>;
  total: number;
  returnUrl: string;
  disabled?: boolean;
  once?: boolean;
  /** Après une demande de virement : revenir au site d'origine (le paiement par carte y revient seul). */
  after?: { href: string; label: string } | null;
}) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const { session } = useAuth();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  // Jamais coché d'avance : sans ce choix, la personne paie une seule période.
  const [autoRenew, setAutoRenew] = useState(false);
  const [codeInput, setCodeInput] = useState("");
  const [codeBusy, setCodeBusy] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [solidarity, setSolidarity] = useState<{ code: string; key: string; amount: number; renewal: number } | null>(null);
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null);
  const euros = (cents: number) => orderMoney(cents, "eur", i18n.language || "fr");

  // Le code solidaire ne part qu'une fois vérifié pour ce choix.
  const choiceKey = JSON.stringify(choice);
  const reduction = solidarity?.key === choiceKey ? solidarity : null;
  const order = { ...choice, ...(reduction ? { solidarity_code: reduction.code } : {}) };
  const toPay = reduction?.amount ?? total;
  const renewal = reduction?.renewal ?? total;
  // Un code tapé mais pas appliqué ferait payer le plein tarif sans prévenir.
  const codePending = !!codeInput.trim() && !reduction;
  const blocked = !plan || total <= 0 || busy || codePending || disabled;
  const monthly = plan?.billing_interval === "month";

  const applyCode = async () => {
    setCodeBusy(true);
    const { data, error } = await callFunction<{ amount_cents: number; renewal_cents: number }>("guild-euro-checkout", { ...choice, solidarity_code: codeInput, preview: true });
    setCodeBusy(false);
    setCodeError(error ? t(`orderErrors.${error.code}`, { defaultValue: t("orderErrors.other") }) : null);
    setSolidarity(data ? { code: codeInput, key: choiceKey, amount: data.amount_cents, renewal: data.renewal_cents } : null);
  };

  const pay = async () => {
    setBusy(true);
    const { data, error } = await callFunction<{ url?: string }>("guild-euro-checkout", { ...order, auto_renew: autoRenew, return_url: returnUrl });
    setBusy(false);
    if (!data?.url) {
      toast({ title: t("membershipPayment.notStarted"), description: t(`orderErrors.${error?.code}`, { defaultValue: error?.message ?? t("orderErrors.other") }), variant: "destructive" });
      return;
    }
    setCheckoutUrl(data.url);
    openStripePage(data.url);
  };

  return (
    <div className="space-y-3">
      {plan && total > 0 && (
        <>
          <div className="space-y-1">
            <Label htmlFor={`${id}-code`} className="text-xs">{t("solidarityCodes.field")}</Label>
            <div className="flex gap-2">
              <Input id={`${id}-code`} value={codeInput} maxLength={30} autoComplete="off" disabled={codeBusy} onChange={(e) => { setCodeInput(e.target.value.toUpperCase()); setSolidarity(null); setCodeError(null); }} />
              <Button type="button" variant="outline" className="shrink-0" onClick={applyCode} disabled={codeBusy || disabled || !codeInput.trim() || !!reduction}>
                {codeBusy && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}{t("solidarityCodes.apply")}
              </Button>
            </div>
            {codeError && <p className="text-xs text-destructive" role="alert">{codeError}</p>}
            {reduction && <p className="text-xs text-primary" role="status">{t("solidarityCodes.applied", { amount: euros(reduction.amount) })}</p>}
            {codePending && !codeBusy && !codeError && <p className="text-xs text-muted-foreground">{t(solidarity ? "solidarityCodes.reapply" : "solidarityCodes.applyOrClear")}</p>}
          </div>
          {!once && <div className="flex items-start gap-2 rounded-md border border-border p-2.5">
            <Checkbox id={`${id}-renew`} className="mt-0.5" checked={autoRenew} onCheckedChange={(v) => setAutoRenew(v === true)} aria-describedby={`${id}-renew-hint`} />
            <div className="space-y-1">
              <Label htmlFor={`${id}-renew`} className="text-sm leading-snug">{t("euroRenewal.authorise")}</Label>
              <p id={`${id}-renew-hint`} className="text-xs text-muted-foreground" aria-live="polite">
                {autoRenew ? t(monthly ? "euroRenewal.onMonth" : "euroRenewal.onYear", { amount: euros(renewal) }) : t("euroRenewal.off")}
              </p>
            </div>
          </div>}
        </>
      )}
      <Button size="sm" className="w-full" onClick={pay} disabled={blocked}>
        {busy && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}
        {plan
          ? t(autoRenew && toPay === renewal ? (monthly ? "membershipPayment.payMonth" : "membershipPayment.payYear") : "membershipPayment.pay", { amount: euros(toPay) })
          : t("membershipPayment.chooseFirst")}
      </Button>
      {plan?.transfer_allowed && session?.user?.email && (
        <MembershipTransferButton guildId={choice.guild_id} userId={session.user.id} email={session.user.email} order={order} total={euros(toPay)} disabled={blocked} after={after} />
      )}
      {checkoutUrl && (
        <a href={checkoutUrl} target="_blank" rel="noopener noreferrer" className="flex items-center justify-center gap-1 text-xs text-primary underline underline-offset-2">
          {t("membershipPayment.openHere")} <ExternalLink className="h-3 w-3" />
        </a>
      )}
      <p className="text-[11px] text-muted-foreground">{t("euroRenewal.secure")}</p>
    </div>
  );
}
