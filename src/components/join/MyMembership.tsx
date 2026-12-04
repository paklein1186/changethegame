import { useState } from "react";
import { useTranslation } from "react-i18next";
import { CalendarClock, CreditCard, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { openStripePage } from "@/components/guild/MembershipPayment";
import { callFunction } from "@/lib/callFunction";
import { planRenewal, type MembershipPlanRow } from "@/lib/joinGuild";

/**
 * « Mon adhésion » sur /rejoindre : chaque formule active, sa date de fin et ce qui se passe à cette date.
 * La personne qui paie par carte arrête ou reprend le renouvellement ici, et gère sa carte et ses factures dans Stripe.
 * Changer de formule ou retirer des sièges prend effet à l'échéance (décision de PA) : on arrête le renouvellement,
 * puis on choisit la nouvelle formule plus bas.
 */
export function MyMembership({ guildId, userId, plans, labels, onChanged, children }: {
  guildId: string; userId: string; plans: MembershipPlanRow[]; labels: Record<string, string>; onChanged: () => void; children?: React.ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const date = (iso: string) => new Date(iso).toLocaleDateString(i18n.language, { day: "numeric", month: "long", year: "numeric" });
  const payer = plans.some((p) => planRenewal(p, userId).canToggle);

  const toggle = async (p: MembershipPlanRow, renew: boolean) => {
    setBusy(p.plan_code);
    const { error } = await callFunction<{ cancel_at_period_end: boolean }>("guild-euro-renewal", { guild_id: guildId, plan_code: p.plan_code, renew });
    setBusy(null);
    if (error) { toast({ title: t("joinGuild.mine.renewalFailed"), description: error.message ? t(`joinGuild.mine.errors.${error.message}`, { defaultValue: "" }) || undefined : undefined, variant: "destructive" }); return; }
    toast({ title: t(renew ? "joinGuild.mine.renewalOn" : "joinGuild.mine.renewalOff") });
    onChanged();
  };
  const portal = async () => {
    setBusy("portal");
    const { data, error } = await callFunction<{ url: string }>("guild-euro-portal", { guild_id: guildId, return_url: window.location.href.split("#")[0] });
    setBusy(null);
    if (error || !data?.url) { toast({ title: t("joinGuild.mine.portalFailed"), description: error?.message ?? undefined, variant: "destructive" }); return; }
    openStripePage(data.url);
  };

  return (
    <section className="space-y-3 rounded-xl border border-border bg-card p-4 text-sm" aria-labelledby="my-membership-title">
      <h2 id="my-membership-title" className="font-display text-lg font-semibold">{t("joinGuild.mine.title")}</h2>
      <ul className="divide-y divide-border">
        {plans.map((p) => {
          const r = planRenewal(p, userId);
          return (
            <li key={p.plan_code} className="space-y-2 py-3 first:pt-0 last:pb-0">
              <p className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{labels[p.plan_code] ?? p.plan_code}</span>
                <Badge variant={p.status === "grace" ? "outline" : "default"}>{t(p.status === "grace" ? "joinGuild.mine.grace" : "joinGuild.mine.active")}</Badge>
              </p>
              <p className="flex items-start gap-1.5 text-muted-foreground">
                <CalendarClock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <span>{t(`joinGuild.mine.ends.${r.kind}`, { date: r.end ? date(r.end) : "" })}</span>
              </p>
              {r.canToggle && (
                <Button size="sm" variant="outline" disabled={busy === p.plan_code} onClick={() => toggle(p, r.kind === "stops")}>
                  {busy === p.plan_code && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
                  {t(r.kind === "stops" ? "joinGuild.mine.resume" : "joinGuild.mine.stop")}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {payer && (
        <Button size="sm" variant="ghost" className="-ml-2" disabled={busy === "portal"} onClick={portal}>
          {busy === "portal" ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <CreditCard className="mr-1.5 h-4 w-4" />}
          {t("joinGuild.mine.portal")}
        </Button>
      )}
      <p className="text-xs text-muted-foreground">{t("joinGuild.mine.changeHint")}</p>
      {children}
    </section>
  );
}
