/**
 * La seule description des classes de parts A, B et C (prix, voix, sièges, qui peut souscrire), partagée par l'onglet
 * Coopérative (/about?tab=cooperative) et /shares. Les chiffres viennent de SHARE_CLASSES (`shareClassFacts`) ;
 * chaque page peut remplacer le bouton d'une classe (le choix du nombre de parts B sur /shares). Tant que l'achat est
 * fermé (`SHARE_PURCHASE_OPEN`), chaque classe propose « Manifester mon intérêt » au lieu d'acheter ou de postuler.
 */
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowRight, Building2, CheckCircle2, Lock, Shield, Star, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { ShareClass } from "@/lib/colleges";
import { SHARE_CLASS_MAILTO, SHARE_CLASS_ORDER, SHARE_PURCHASE_OPEN, shareClassFacts } from "@/lib/shareClassFacts";
import { ShareInterestButton } from "@/components/shares/ShareInterestButton";

const STYLE: Record<ShareClass, { icon: LucideIcon; tone: string; badge: string; border: string }> = {
  A: { icon: Shield, tone: "text-warning-foreground bg-warning/10", badge: "bg-warning/10 text-warning-foreground border-warning/20", border: "border-border" },
  B: { icon: Star, tone: "text-primary bg-primary/10", badge: "bg-primary/10 text-primary border-primary/20", border: "border-primary/30" },
  C: { icon: Building2, tone: "text-blue-500 bg-blue-500/10", badge: "bg-blue-500/10 text-blue-600 border-blue-500/20", border: "border-border" },
};

const list = (value: unknown): string[] => (Array.isArray(value) ? value.map(String) : []);

function DefaultAction({ shareClass, purchaseOpen }: { shareClass: ShareClass; purchaseOpen: boolean }) {
  const { t } = useTranslation();
  if (!purchaseOpen) return <ShareInterestButton shareClass={shareClass} variant={shareClass === "B" ? "default" : "outline"} />;
  if (shareClass === "B") {
    return (
      <Button asChild className="gap-2">
        <Link to="/shares">{t("shareClasses.B.cta")} <ArrowRight className="h-4 w-4" /></Link>
      </Button>
    );
  }
  return (
    <Button variant="outline" asChild className="gap-2">
      <a href={SHARE_CLASS_MAILTO[shareClass]}>{t(`shareClasses.${shareClass}.cta`)} <ArrowRight className="h-4 w-4" /></a>
    </Button>
  );
}

function ShareClassCard({ shareClass, action, purchaseOpen }: { shareClass: ShareClass; action?: ReactNode; purchaseOpen: boolean }) {
  const { t, i18n } = useTranslation();
  const facts = shareClassFacts(shareClass, t, i18n.language ?? "fr");
  const style = STYLE[shareClass];
  const Icon = style.icon;
  const rights = list(t(`shareClasses.${shareClass}.rights`, { returnObjects: true }));
  const commitments = shareClass === "C" ? list(t("shareClasses.C.commitments", { returnObjects: true })) : [];

  return (
    <article className={`rounded-2xl border ${style.border} bg-card overflow-hidden`}>
      <header className="flex flex-wrap items-center gap-3 px-6 py-4 border-b border-border bg-muted/30">
        <div className={`h-9 w-9 rounded-lg flex items-center justify-center ${style.tone}`}>
          <Icon className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <h3 className="font-display font-bold text-foreground">{facts.title}</h3>
          <p className="text-xs text-muted-foreground">{t(`shareClasses.${shareClass}.audience`)}</p>
        </div>
        <Badge className={`sm:ml-auto ${style.badge}`}>{facts.price}</Badge>
      </header>
      <div className="p-6 space-y-5">
        <p className="text-sm text-muted-foreground leading-relaxed">{t(`shareClasses.${shareClass}.desc`)}</p>
        <div className="grid sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t("shareClasses.rights")}</p>
            {rights.map((r) => (
              <div key={r} className="flex items-start gap-2 text-sm">
                <CheckCircle2 className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                <span>{r}</span>
              </div>
            ))}
          </div>
          <div className="space-y-3">
            <dl className="rounded-lg bg-muted/50 border border-border p-4 space-y-2 text-sm">
              <div className="flex justify-between gap-3"><dt className="text-muted-foreground">{t("shareClasses.facts.price")}</dt><dd className="font-semibold text-right">{facts.price}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted-foreground">{t("shareClasses.facts.votes")}</dt><dd className="font-semibold text-right">{facts.votes}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted-foreground">{t("shareClasses.facts.seats")}</dt><dd className="font-semibold text-right">{facts.seats}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted-foreground">{t("shareClasses.facts.who")}</dt><dd className="font-semibold text-right">{facts.who}</dd></div>
            </dl>
            {commitments.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t("shareClasses.commitments")}</p>
                {commitments.map((c) => (
                  <div key={c} className="flex items-start gap-2 text-sm text-muted-foreground">
                    <Lock className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    <span>{c}</span>
                  </div>
                ))}
              </div>
            )}
            <p className="text-xs text-muted-foreground">{t(`shareClasses.${shareClass}.note`)}</p>
          </div>
        </div>
        {action ?? <DefaultAction shareClass={shareClass} purchaseOpen={purchaseOpen} />}
      </div>
    </article>
  );
}

export function ShareClassCards({
  actions = {},
  purchaseOpen = SHARE_PURCHASE_OPEN,
}: {
  actions?: Partial<Record<ShareClass, ReactNode>>;
  /** Achat ouvert : par défaut le drapeau `SHARE_PURCHASE_OPEN` ; un test peut le forcer. */
  purchaseOpen?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div className="space-y-6">
      {SHARE_CLASS_ORDER.map((c) => (
        <ShareClassCard key={c} shareClass={c} action={actions[c]} purchaseOpen={purchaseOpen} />
      ))}
      <p className="text-xs text-muted-foreground">{t("shareClasses.footnote")}</p>
    </div>
  );
}
