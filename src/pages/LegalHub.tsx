import { Fragment, lazy, Suspense, useEffect, type ComponentType, type LazyExoticComponent } from "react";
import { Navigate, useLocation, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { PageShell } from "@/components/PageShell";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import {
  LEGAL_RULES_SECTIONS,
  LEGAL_TAB_LABELS,
  LEGAL_TABS,
  legalRedirectUrl,
  resolveLegalTab,
  type LegalRulesSection,
  type LegalTab,
} from "@/lib/legalRedirects";

/**
 * « Légal » (lot 6 de l'audit « À propos ») : cinq onglets. « Règles & IA » empile les anciennes pages orphelines
 * (Règles de la communauté, Éthique IA, Sécurité), chacune sous son ancre. Le contact a sa propre page (/contact).
 * Les anciennes adresses mènent ici par `LEGAL_REDIRECTS` (src/lib/legalRedirects.ts).
 */

type Embeddable = LazyExoticComponent<ComponentType<{ embedded?: boolean }>>;

const LegalNoticePage = lazy(() => import("@/pages/LegalNoticePage"));
const TermsPage = lazy(() => import("@/pages/TermsPage"));
const PrivacyPage = lazy(() => import("@/pages/PrivacyPage"));
const CookiesPage = lazy(() => import("@/pages/CookiesPage"));
const CommunityGuidelinesPage = lazy(() => import("@/pages/CommunityGuidelinesPage"));
const AIEthicsPage = lazy(() => import("@/pages/AIEthicsPage"));
const SecurityPage = lazy(() => import("@/pages/SecurityPage"));

const RULES_PAGES: Record<LegalRulesSection, Embeddable> = {
  "community-guidelines": CommunityGuidelinesPage,
  "ai-ethics": AIEthicsPage,
  security: SecurityPage,
};

/** Ce que chaque onglet empile, dans l'ordre de lecture, avec l'ancre de chaque section quand elle en a une. */
const TAB_SECTIONS: Record<LegalTab, { anchor?: string; Page: Embeddable }[]> = {
  mentions: [{ Page: LegalNoticePage }],
  terms: [{ Page: TermsPage }],
  privacy: [{ Page: PrivacyPage }],
  cookies: [{ Page: CookiesPage }],
  rules: LEGAL_RULES_SECTIONS.map((anchor) => ({ anchor, Page: RULES_PAGES[anchor] })),
};

/** Une fois l'onglet chargé, amène l'ancre de l'adresse (`#security`, `#privacy-cookies`…) à l'écran. */
function ScrollToAnchor({ hash }: { hash: string }): null {
  useEffect(() => {
    const id = decodeURIComponent(hash.replace(/^#/, ""));
    if (!id) return;
    const frame = requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: "start" }));
    return () => cancelAnimationFrame(frame);
  }, [hash]);
  return null;
}

export default function LegalHub() {
  const [params, setParams] = useSearchParams();
  const { search, hash } = useLocation();
  const tab = resolveLegalTab(params.get("tab"));
  const { t } = useTranslation();
  useDocumentTitle(`${t(LEGAL_TAB_LABELS[tab])} · ${t("legalHub.title")}`);

  // Un ancien nom d'onglet (`?tab=contact`, `?tab=security`) mène à sa nouvelle place, les autres paramètres gardés.
  const redirect = legalRedirectUrl("/legal", search, hash);
  if (redirect) return <Navigate to={redirect} replace />;

  return (
    <PageShell>
      <div className="max-w-4xl mx-auto py-8 px-4">
        <h1 className="font-display text-2xl sm:text-3xl font-bold mb-1">{t("legalHub.title")}</h1>
        <p className="text-muted-foreground mb-6">{t("legalHub.subtitle")}</p>
        <Tabs value={tab} onValueChange={(v) => setParams({ tab: v }, { replace: true })}>
          <TabsList className="flex-wrap h-auto gap-1 mb-6">
            {LEGAL_TABS.map((value) => (
              <TabsTrigger key={value} value={value} className="text-xs sm:text-sm">
                {t(LEGAL_TAB_LABELS[value])}
              </TabsTrigger>
            ))}
          </TabsList>
          <Suspense fallback={<div className="py-12 text-center text-muted-foreground text-sm">{t("common.loading")}</div>}>
            {LEGAL_TABS.map((value) => (
              <TabsContent key={value} value={value}>
                <div className="space-y-12">
                  {TAB_SECTIONS[value].map(({ anchor, Page }, i) => (
                    <Fragment key={anchor ?? i}>
                      {i > 0 && <hr className="border-border" />}
                      <div id={anchor} className={anchor ? "scroll-mt-24" : undefined}>
                        <Page embedded />
                      </div>
                    </Fragment>
                  ))}
                </div>
                <ScrollToAnchor hash={hash} />
              </TabsContent>
            ))}
          </Suspense>
        </Tabs>
      </div>
    </PageShell>
  );
}
