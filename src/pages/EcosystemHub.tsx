import { lazy, Suspense } from "react";
import { Navigate, useLocation, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { PageShell } from "@/components/PageShell";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { ECONOMY_TAB_LABELS, ECONOMY_TABS, economyRedirectUrl, resolveEconomyTab } from "@/lib/economyRedirects";

const CurrenciesTab = lazy(() => import("@/components/economy/CurrenciesTab"));
const QuestFundingPage = lazy(() => import("@/pages/QuestFundingPage"));
const TrustGraphPage = lazy(() => import("@/pages/TrustGraphPage"));

/**
 * « Économie » (lot 7 de l'audit « À propos ») : trois onglets, Monnaies & valeur par défaut. Les anciens onglets
 * (revenue, credits, ovn, governance) mènent à leur nouvelle place par `economyRedirectUrl`.
 */
export default function EcosystemHub() {
  const [params, setParams] = useSearchParams();
  const { pathname, search, hash } = useLocation();
  const { t } = useTranslation();
  const tab = resolveEconomyTab(params.get("tab"));
  const redirect = economyRedirectUrl(pathname, search, hash);

  if (redirect) return <Navigate to={redirect} replace />;

  return (
    <PageShell>
      <div className="max-w-4xl mx-auto py-8 px-4">
        <h1 className="font-display text-2xl sm:text-3xl font-bold mb-1">{t("economyHub.title")}</h1>
        <p className="text-muted-foreground mb-6">{t("economyHub.subtitle")}</p>
        <Tabs value={tab} onValueChange={(v) => setParams({ tab: v }, { replace: true })}>
          <TabsList className="flex-wrap h-auto gap-1 mb-6">
            {ECONOMY_TABS.map((value) => (
              <TabsTrigger key={value} value={value} className="text-xs sm:text-sm">
                {t(ECONOMY_TAB_LABELS[value])}
              </TabsTrigger>
            ))}
          </TabsList>
          <Suspense fallback={<div className="py-12 text-center text-muted-foreground text-sm">{t("common.loading")}</div>}>
            <TabsContent value="currencies"><CurrenciesTab /></TabsContent>
            <TabsContent value="funding"><QuestFundingPage embedded /></TabsContent>
            <TabsContent value="trust"><TrustGraphPage embedded /></TabsContent>
          </Suspense>
        </Tabs>
      </div>
    </PageShell>
  );
}
