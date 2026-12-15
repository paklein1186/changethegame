import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { ArrowLeft, Rocket, Users, GraduationCap, Bot, Zap, ArrowRight, Sparkles } from "lucide-react";
import { CurrencyIcon } from "@/components/CurrencyIcon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageShell } from "@/components/PageShell";
import { usePlanLimits } from "@/hooks/usePlanLimits";

/**
 * Ce que les crédits paient vraiment (2026-12-15) : une quête, une guilde ou une formation au-delà de la formule,
 * débitée par la base au moment de la création (buy_plan_extra, prix de plan_extra_cost lus par my_plan_usage), et
 * les agents payants (pay_agent, prix sur la fiche de chaque agent). Les mises en avant, la séance IA Pro et la
 * réduction de commission affichées auparavant n'existaient pas : rien ne les vendait ni ne les appliquait.
 */
export default function CreditShopPage() {
  const { t } = useTranslation();
  const { userCredits, extraQuestCost, extraGuildCost, extraCourseCost } = usePlanLimits();

  const items = [
    { key: "quest", icon: <Rocket className="h-5 w-5" />, label: t("uiCreditShopPage.createAnExtraQuest"), description: t("uiCreditShopPage.exceedYourPlanSQuestLimit"), cost: extraQuestCost },
    { key: "guild", icon: <Users className="h-5 w-5" />, label: t("uiCreditShopPage.createAnExtraGuild"), description: t("uiCreditShopPage.exceedYourPlanGuildLimit"), cost: extraGuildCost },
    { key: "course", icon: <GraduationCap className="h-5 w-5" />, label: t("uiCreditShopPage.createAnExtraCourse"), description: t("uiCreditShopPage.exceedYourPlanCourseLimit"), cost: extraCourseCost },
  ];

  return (
    <PageShell>
      <div className="max-w-3xl mx-auto space-y-6 pb-16">
        <Link to="/me" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors">
          <ArrowLeft className="h-4 w-4" /> {t("uiCreditShopPage.backToMe")}
        </Link>

        <div className="text-center space-y-2">
          <h1 className="font-display text-2xl font-bold flex items-center justify-center gap-2">
            <Sparkles className="h-6 w-6 text-primary" /> {t("uiCreditShopPage.creditShop")}
          </h1>
          <p className="text-muted-foreground text-sm max-w-md mx-auto">{t("uiCreditShopPage.whatCreditsPayFor")}</p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <Badge variant="outline" className="text-base px-4 py-1.5 gap-2 font-semibold tabular-nums">
              <CurrencyIcon currency="credits" className="h-4 w-4" />
              {userCredits.toLocaleString()} {t("uiCreditShopPage.credits")}
            </Badge>
            <Button variant="outline" size="sm" className="gap-1.5 text-xs" asChild>
              <Link to="/me/credits"><Zap className="h-3.5 w-3.5" /> {t("uiCreditShopPage.topUp")}</Link>
            </Button>
          </div>
        </div>

        <section className="space-y-3" aria-labelledby="credit-shop-capacity">
          <div>
            <h2 id="credit-shop-capacity" className="font-display font-semibold text-lg">{t("uiCreditShopPage.extraCapacity")}</h2>
            <p className="text-xs text-muted-foreground">{t("uiCreditShopPage.goBeyondYourPlanLimits")}</p>
          </div>
          <ul className="grid gap-2">
            {items.map((item) => (
              <li key={item.key} className="flex items-center gap-4 rounded-xl border border-border bg-card px-4 py-3">
                <div className="flex-shrink-0 h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center text-primary">{item.icon}</div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-sm">{item.label}</p>
                  <p className="text-xs text-muted-foreground">{item.description}</p>
                </div>
                <Badge variant="secondary" className="text-xs font-mono shrink-0 tabular-nums">{item.cost} cr</Badge>
              </li>
            ))}
            <li className="flex items-center gap-4 rounded-xl border border-border bg-card px-4 py-3">
              <div className="flex-shrink-0 h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center text-primary"><Bot className="h-5 w-5" /></div>
              <div className="flex-1 min-w-0">
                <p className="font-medium text-sm">{t("uiCreditShopPage.paidAgents")}</p>
                <p className="text-xs text-muted-foreground">{t("uiCreditShopPage.paidAgentsHint")}</p>
              </div>
              <Button variant="ghost" size="sm" className="shrink-0 text-xs" asChild>
                <Link to="/agents">{t("uiCreditShopPage.seeAgents")}</Link>
              </Button>
            </li>
          </ul>
        </section>

        <div className="rounded-xl border border-border bg-muted/30 p-5 space-y-3">
          <h3 className="font-display font-semibold text-sm flex items-center gap-2">
            <CurrencyIcon currency="credits" className="h-4 w-4" /> {t("uiCreditShopPage.howToGetCredits")}
          </h3>
          <div className="grid sm:grid-cols-3 gap-3 text-xs text-muted-foreground">
            <div className="flex items-start gap-2">
              <ArrowRight className="h-3.5 w-3.5 mt-0.5 text-primary shrink-0" />
              <span>
                <strong className="text-foreground">{t("uiCreditShopPage.buyWith")}</strong> {t("uiCreditShopPage.instantStripePurchaseFromThe")}{" "}
                <Link to="/me/credits" className="text-primary hover:underline">{t("uiCreditShopPage.topUpPage")}</Link>.
              </span>
            </div>
            <div className="flex items-start gap-2">
              <ArrowRight className="h-3.5 w-3.5 mt-0.5 text-primary shrink-0" />
              <span><strong className="text-foreground">{t("uiCreditShopPage.exchangeCtg")}</strong> {t("uiCreditShopPage.convertContributionTokensEarnedThroughQuests")}</span>
            </div>
            <div className="flex items-start gap-2">
              <ArrowRight className="h-3.5 w-3.5 mt-0.5 text-primary shrink-0" />
              <span><strong className="text-foreground">{t("uiCreditShopPage.levelUp")}</strong> {t("uiCreditShopPage.earnBonusCreditsAtXpLevel")}</span>
            </div>
          </div>
        </div>

        <p className="text-[11px] text-muted-foreground text-center">{t("uiCreditShopPage.creditsAreNonRefundableSubjectTo")}</p>
      </div>
    </PageShell>
  );
}
