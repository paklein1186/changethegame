import { Link } from "react-router-dom";
import { PageShell } from "@/components/PageShell";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { useTranslation } from "react-i18next";
import { Users, Landmark, ArrowRight, CheckCircle2, TrendingUp, Vote, Layers } from "lucide-react";
import { ShareClassCards } from "@/components/shares/ShareClassCards";
import { CollegesNote } from "@/components/shares/CollegesNote";
import { SHARE_CLASS_MAILTO, votesByClass } from "@/lib/shareClassFacts";

const WHY_ICONS = [Users, Vote, TrendingUp];
const SURPLUS_ICONS = [Layers, TrendingUp, Landmark, Users];

export default function CooperativeVenturePage({ embedded }: { embedded?: boolean }) {
  const { t } = useTranslation();
  const whyCards = t("cooperativeVenturePage.whyCards", { returnObjects: true }) as { title: string; desc: string }[];
  const surplusPools = t("cooperativeVenturePage.surplusPools", { returnObjects: true }) as { pct: string; label: string; desc: string }[];
  const contributionItems = t("cooperativeVenturePage.contributionItems", { returnObjects: true }) as string[];

  const content = (
    <div className={embedded ? "max-w-3xl mx-auto px-4 space-y-20" : "max-w-3xl mx-auto py-12 sm:py-20 px-4 space-y-20"}>

        {/* Hero */}
        <section className="space-y-5">
          <Badge variant="outline" className="text-xs tracking-widest uppercase font-mono">
            {t("cooperativeVenturePage.badge")}
          </Badge>
          <h1 className="text-3xl sm:text-4xl font-display font-bold leading-tight text-foreground">
            {t("cooperativeVenturePage.heroTitle")}
          </h1>
          <p className="text-lg text-muted-foreground leading-relaxed max-w-2xl">
            {t("cooperativeVenturePage.heroDesc")}
          </p>
        </section>

        <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-4 flex items-start gap-3">
          <span className="text-amber-500 text-lg">⚠️</span>
          <div>
            <p className="text-sm font-semibold text-foreground">{t("uiCooperativeVenturePage.alphaPhaseShareholdingStructure")}</p>
            <p className="text-sm text-muted-foreground">{t("uiCooperativeVenturePage.theShareClassesGovernanceWeightsAnd")}</p>
          </div>
        </div>

        <Separator />

        {/* Why coop-like */}
        <section className="space-y-6">
          <h2 className="text-2xl font-display font-semibold text-foreground">{t("cooperativeVenturePage.whyTitle")}</h2>
          <div className="grid sm:grid-cols-3 gap-4">
            {Array.isArray(whyCards) && whyCards.map((card, i) => {
              const Icon = WHY_ICONS[i];
              return (
                <div key={i} className="rounded-xl border border-border bg-card p-5 space-y-3">
                  <div className="h-9 w-9 rounded-lg bg-primary/10 flex items-center justify-center">
                    <Icon className="h-4.5 w-4.5 text-primary" />
                  </div>
                  <h3 className="font-semibold text-foreground">{card.title}</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">{card.desc}</p>
                </div>
              );
            })}
          </div>
        </section>

        <Separator />

        {/* Share classes */}
        <section className="space-y-8">
          <div>
            <h2 className="text-2xl font-display font-semibold text-foreground">{t("cooperativeVenturePage.shareClassesTitle")}</h2>
            <p className="text-muted-foreground mt-2">{t("cooperativeVenturePage.shareClassesSubtitle")}</p>
          </div>

          <ShareClassCards />
        </section>

        <Separator />

        {/* Governance */}
        <section className="space-y-6">
          <div>
            <h2 className="text-2xl font-display font-semibold text-foreground">{t("cooperativeVenturePage.governanceTitle")}</h2>
            <p className="text-muted-foreground mt-2 text-sm leading-relaxed">{t("cooperativeVenturePage.governanceDesc", votesByClass())}</p>
          </div>
          <CollegesNote />
          <p className="text-xs text-muted-foreground">{t("cooperativeVenturePage.govXPNote")}</p>
        </section>

        <Separator />

        {/* Surplus */}
        <section className="space-y-6">
          <div>
            <h2 className="text-2xl font-display font-semibold text-foreground">{t("cooperativeVenturePage.surplusTitle")}</h2>
            <p className="text-muted-foreground mt-2 text-sm">{t("cooperativeVenturePage.surplusDesc")}</p>
          </div>
          <div className="grid sm:grid-cols-4 gap-3">
            {Array.isArray(surplusPools) && surplusPools.map((pool, i) => {
              const Icon = SURPLUS_ICONS[i];
              return (
                <div key={i} className="rounded-xl border border-border bg-card p-4 space-y-2">
                  <p className="text-2xl font-display font-bold text-foreground">{pool.pct}</p>
                  <div className="flex items-center gap-1.5">
                    <Icon className="h-3.5 w-3.5 text-primary" />
                    <p className="text-sm font-semibold text-foreground">{pool.label}</p>
                  </div>
                  <p className="text-xs text-muted-foreground">{pool.desc}</p>
                </div>
              );
            })}
          </div>
        </section>

        <Separator />

        {/* Where contributions go */}
        <section className="space-y-4">
          <h2 className="text-2xl font-display font-semibold text-foreground">{t("cooperativeVenturePage.contributionTitle")}</h2>
          <div className="grid sm:grid-cols-2 gap-3">
            {Array.isArray(contributionItems) && contributionItems.map((item) => (
              <div key={item} className="flex items-start gap-2.5 text-sm">
                <CheckCircle2 className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                <span className="text-foreground/90">{item}</span>
              </div>
            ))}
          </div>
        </section>

        {/* CTA */}
        <section className="rounded-2xl border border-primary/20 bg-primary/5 p-8 text-center space-y-4">
          <h2 className="text-xl font-display font-bold text-foreground">{t("cooperativeVenturePage.ctaTitle")}</h2>
          <p className="text-muted-foreground text-sm max-w-md mx-auto">{t("cooperativeVenturePage.ctaDesc")}</p>
          <div className="flex flex-wrap gap-3 justify-center pt-2">
            <Button asChild className="gap-2">
              <Link to="/shares">{t("cooperativeVenturePage.ctaClassB")} <ArrowRight className="h-4 w-4" /></Link>
            </Button>
            <Button variant="outline" asChild>
              <a href={SHARE_CLASS_MAILTO.A}>{t("cooperativeVenturePage.ctaClassA")}</a>
            </Button>
            <Button variant="ghost" asChild>
              <a href={SHARE_CLASS_MAILTO.C}>{t("cooperativeVenturePage.ctaClassC")}</a>
            </Button>
          </div>
        </section>

      </div>
  );
  if (embedded) return content;
  return <PageShell>{content}</PageShell>;
}
