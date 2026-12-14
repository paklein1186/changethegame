import { Fragment, lazy, Suspense, useEffect, type ComponentType, type LazyExoticComponent } from "react";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { PageShell } from "@/components/PageShell";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { ABOUT_TABS, ABOUT_TAB_LABELS, resolveAboutTab, type AboutTab } from "@/lib/aboutRedirects";

/**
 * « À propos » : une seule porte à six onglets (lot 3 de l'audit, décision 5 de PA du 2026-12-15).
 * Ce lot ne pose que le squelette : chaque onglet empile les pages existantes qu'il remplacera, sans en réécrire
 * le texte ; les fusions de contenu viennent aux lots 4 (En bref, Comment ça marche), 5 (Coopérative) et 7
 * (Feuille de route). Les anciennes adresses mènent ici par `ABOUT_REDIRECTS` (src/lib/aboutRedirects.ts).
 */

type Embeddable = LazyExoticComponent<ComponentType<{ embedded?: boolean }>>;

const PurposePage = lazy(() => import("@/pages/PurposePage"));
const AboutPage = lazy(() => import("@/pages/AboutPage"));
const ProductVisionPage = lazy(() => import("@/pages/ProductVisionPage"));
const UseCasesPage = lazy(() => import("@/pages/UseCasesPage"));
const HowItWorksPage = lazy(() => import("@/pages/HowItWorksPage"));
const CooperativeVenturePage = lazy(() => import("@/pages/CooperativeVenturePage"));
const GovernancePage = lazy(() => import("@/pages/GovernancePage"));
const ManifestoPage = lazy(() => import("@/pages/ManifestoPage"));
const RoadmapPage = lazy(() => import("@/pages/RoadmapPage"));
const WhatComesNextPage = lazy(() => import("@/pages/WhatComesNextPage"));
const TeamSection = lazy(() => import("@/pages/TeamHub").then((m) => ({ default: m.TeamTab })));
const TeamCooperativeSection = lazy(() => import("@/pages/TeamHub").then((m) => ({ default: m.CooperativeTab })));
const NetworksSection = lazy(() => import("@/pages/TeamHub").then((m) => ({ default: m.NetworksTab })));

/** Ce que chaque onglet empile, dans l'ordre de lecture. */
const TAB_SECTIONS: Record<AboutTab, Embeddable[]> = {
  // Fusion à venir (lot 4) : Raison d'être, À propos, La Plateforme, Cas d'usage.
  brief: [PurposePage, AboutPage, ProductVisionPage, UseCasesPage],
  "how-it-works": [HowItWorksPage],
  // Fusion à venir (lot 5) : la coopérative, l'onglet coopérative de l'équipe, la gouvernance de la coopérative.
  cooperative: [CooperativeVenturePage, TeamCooperativeSection, GovernancePage],
  team: [TeamSection, NetworksSection],
  manifesto: [ManifestoPage],
  // Fusion à venir (lot 7) : feuille de route et « Et après ? ».
  roadmap: [RoadmapPage, WhatComesNextPage],
};

export default function AboutHub() {
  const [params, setParams] = useSearchParams();
  const raw = params.get("tab");
  const tab = resolveAboutTab(raw);
  const { t } = useTranslation();

  // Un ancien nom d'onglet (`/about?tab=purpose`) est remplacé par le nom actuel, les autres paramètres gardés.
  useEffect(() => {
    if (raw === null || raw === tab) return;
    const next = new URLSearchParams(params);
    next.set("tab", tab);
    setParams(next, { replace: true });
  }, [raw, tab, params, setParams]);

  return (
    <PageShell>
      <div className="max-w-4xl mx-auto py-8 px-4">
        <h1 className="font-display text-2xl sm:text-3xl font-bold mb-1">{t("aboutHub.title")}</h1>
        <p className="text-muted-foreground mb-6">{t("aboutHub.subtitle")}</p>
        <Tabs value={tab} onValueChange={(v) => setParams({ tab: v }, { replace: true })}>
          <TabsList className="flex-wrap h-auto gap-1 mb-6">
            {ABOUT_TABS.map((value) => (
              <TabsTrigger key={value} value={value} className="text-xs sm:text-sm">
                {t(ABOUT_TAB_LABELS[value])}
              </TabsTrigger>
            ))}
          </TabsList>
          <Suspense fallback={<div className="py-12 text-center text-muted-foreground text-sm">{t("common.loading")}</div>}>
            {ABOUT_TABS.map((value) => (
              <TabsContent key={value} value={value}>
                <div className="space-y-12">
                  {TAB_SECTIONS[value].map((Section, i) => (
                    <Fragment key={i}>
                      {i > 0 && <hr className="border-border" />}
                      <Section embedded />
                    </Fragment>
                  ))}
                </div>
              </TabsContent>
            ))}
          </Suspense>
        </Tabs>
      </div>
    </PageShell>
  );
}
