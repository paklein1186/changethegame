import { NewsSection } from "@/components/feed/NewsSection";
import { DigestSections } from "@/components/home/DigestSections";
import { useTranslation } from "react-i18next";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { BauhausShape } from "@/components/home/BauhausShape";
import { motion } from "framer-motion";
import { Network, Sparkles } from "lucide-react";
import { Link } from "react-router-dom";
import { PageShell } from "@/components/PageShell";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useAuth } from "@/hooks/useAuth";
import { usePersona } from "@/hooks/usePersona";
import { useIsOrgRep } from "@/hooks/useIsOrgRep";
import { usePiPanel } from "@/hooks/usePiPanel";
import { MyTaskBoard } from "@/components/home/MyTaskBoard";
import { FollowingActivity } from "@/components/home/FollowingActivity";
import { SectionBanner, HintTooltip, HINTS } from "@/components/onboarding/ContextualHint";
import { OpportunitiesPanel } from "@/components/opportunities/OpportunitiesPanel";
import { HomeOnboardingModules } from "@/components/home/HomeOnboardingModules";
import { PendingActions } from "@/components/home/PendingActions";
import { MyJourneys } from "@/components/home/MyJourneys";
import { Inspirations } from "@/components/home/Inspirations";
import { MyActiveQuests } from "@/components/home/MyActiveQuests";
import { MyGuildsActivity } from "@/components/home/MyGuildsActivity";
import { cn } from "@/lib/utils";

const PERSONA_GREETING_KEYS: Record<string, string> = {
  IMPACT: "home.greetingImpact",
  CREATIVE: "home.greetingCreative",
  HYBRID: "home.greetingHybrid",
  ORG_REP: "home.greetingOrgRep",
  UNSET: "home.greetingDefault"
};

/**
 * Home connectée (audit du 11/12) : ce qui attend la personne (« À traiter »), ses parcours en cours (« Mes
 * parcours », calculés en base), ses quêtes en cours, les opportunités, ce qui bouge dans ses guildes, le résumé du
 * jour, ses tâches et l'activité suivie (retour de PA du 11/12 : la home était trop vide).
 */
export default function HomeFeed() {
  const { t } = useTranslation();
  useDocumentTitle(t("pageTitles.home"));
  const currentUser = useCurrentUser();
  const { user: authUser } = useAuth();
  const { persona } = usePersona();
  const isOrgRep = useIsOrgRep();

  // Org reps get a dedicated homepage persona overlay
  const effectivePersona = isOrgRep ? "ORG_REP" : persona;
  const { openPiPanel, isOpen: isPiOpen } = usePiPanel();
  const userName = (authUser?.name || currentUser.name).split(" ")[0];

  return (
    <PageShell>
      <SectionBanner {...HINTS.banners.home} />
      <BauhausShape />

      {currentUser.id && <HomeOnboardingModules userId={currentUser.id} />}

      {/* With Pi open, the panel takes the hero's place and the lists move up. */}
      {!isPiOpen && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: "easeOut" }}
          className="relative max-w-[960px] mx-auto flex flex-col items-center px-3 sm:px-4 py-6 sm:py-10"
        >
          <p className="text-sm text-muted-foreground mb-1">{t("home.welcome")}, {userName}</p>
          <h1 className="text-lg sm:text-xl font-display font-semibold text-foreground text-center mb-3">
            {t(PERSONA_GREETING_KEYS[effectivePersona] || PERSONA_GREETING_KEYS.UNSET)}
          </h1>
          <button
            onClick={() => openPiPanel()}
            className="flex items-center gap-2 px-5 py-2.5 mb-3 rounded-full bg-primary text-primary-foreground text-sm font-medium shadow-md hover:shadow-lg hover:scale-105 transition-all"
          >
            <Sparkles className="h-4 w-4" />
            {t("pi.talkToPi")}
          </button>
          <Link to="/integrer" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-primary">
            <Network className="h-3.5 w-3.5" />{t("integrateNetwork.homeLink")}
          </Link>
        </motion.div>
      )}

      <div className={cn("max-w-[960px] mx-auto px-3 sm:px-4 pb-8 space-y-5 sm:space-y-6", isPiOpen && "pt-4")}>
        {currentUser.id && (
          <>
            <PendingActions userId={currentUser.id} />
            <MyJourneys userId={currentUser.id} />
            <MyActiveQuests userId={currentUser.id} />
            <OpportunitiesPanel asDigest showMapLink initialCount={3} />
            <MyGuildsActivity userId={currentUser.id} />
            <NewsSection scope="me" limit={5} title={t("networkNews.homeTitle")} subtitle={t("networkNews.homeSubtitle")} seeAllTo="/feed?view=following" />
            <DigestSections userId={currentUser.id} />
            <div>
              <div className="flex items-center gap-2 mb-3">
                <h2 className="text-base font-semibold text-foreground">{t("uiHomeFeed.myTaskBoard")}</h2>
                <HintTooltip {...HINTS.tooltips.taskBoard} />
              </div>
              <MyTaskBoard userId={currentUser.id} />
            </div>
            <Inspirations userId={currentUser.id} />
          </>
        )}
        <FollowingActivity />
      </div>
    </PageShell>
  );
}
