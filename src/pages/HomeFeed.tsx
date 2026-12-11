import { DigestSections } from "@/components/home/DigestSections";
import { useTranslation } from "react-i18next";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { BauhausShape } from "@/components/home/BauhausShape";
import { motion } from "framer-motion";
import { Network, Sparkles } from "lucide-react";
import { Link } from "react-router-dom";
import { useMilestoneChecker } from "@/hooks/useMilestones";
import { PageShell } from "@/components/PageShell";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useAuth } from "@/hooks/useAuth";
import { usePersona } from "@/hooks/usePersona";
import { useIsOrgRep } from "@/hooks/useIsOrgRep";
import { usePiPanel } from "@/hooks/usePiPanel";
import { GuidedPathways } from "@/components/home/GuidedPathways";
import { MyTaskBoard } from "@/components/home/MyTaskBoard";
import { FollowingActivity } from "@/components/home/FollowingActivity";
import { SectionBanner, HintTooltip, HINTS } from "@/components/onboarding/ContextualHint";
import { PathwayCards } from "@/components/onboarding/EconomyOnboarding";
import { useOnboardingProgress } from "@/hooks/useOnboardingProgress";
import { MilestoneJourney } from "@/components/home/MilestoneJourney";
import { OpportunitiesPanel } from "@/components/opportunities/OpportunitiesPanel";
import { HomeOnboardingModules } from "@/components/home/HomeOnboardingModules";
import { PendingActions } from "@/components/home/PendingActions";
import { cn } from "@/lib/utils";

const PERSONA_GREETING_KEYS: Record<string, string> = {
  IMPACT: "home.greetingImpact",
  CREATIVE: "home.greetingCreative",
  HYBRID: "home.greetingHybrid",
  ORG_REP: "home.greetingOrgRep",
  UNSET: "home.greetingDefault"
};

export default function HomeFeed() {
  const { t } = useTranslation();
  useDocumentTitle(t("pageTitles.home"));
  const currentUser = useCurrentUser();
  const { user: authUser } = useAuth();
  const { persona } = usePersona();
  const isOrgRep = useIsOrgRep();
  const { progress, steps } = useOnboardingProgress();
  useMilestoneChecker();

  // Org reps get a dedicated homepage persona overlay
  const effectivePersona = isOrgRep ? "ORG_REP" : persona;
  const { openPiPanel, isOpen: isPiOpen, setPrefillPrompt } = usePiPanel();
  const userName = (authUser?.name || currentUser.name).split(" ")[0];
  const showLegacyPathways = progress.enrichedProfile && progress.contributedTerritory && progress.joinedGuild;

  return (
    <PageShell>
      <SectionBanner {...HINTS.banners.home} />
      <BauhausShape />

      {currentUser.id && <HomeOnboardingModules userId={currentUser.id} />}

      {/* With Pi open, the panel takes the hero's place and the lists move up. */}
      {!isPiOpen && (
        <div className="relative max-w-[960px] mx-auto flex flex-col items-center min-h-[35vh] sm:min-h-[40vh] justify-center px-3 sm:px-4 py-4 sm:py-10">
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: "easeOut" }}
            className="flex flex-col items-center w-full"
          >
            <p className="text-sm text-muted-foreground mb-1">{t("home.welcome")}, {userName}</p>
            <h1 className="text-lg sm:text-xl font-display font-semibold text-foreground text-center mb-3">
              {t(PERSONA_GREETING_KEYS[effectivePersona] || PERSONA_GREETING_KEYS.UNSET)}
            </h1>

            <motion.button
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2 }}
              onClick={() => openPiPanel()}
              className="flex items-center gap-2 px-5 py-2.5 mb-4 sm:mb-5 rounded-full bg-primary text-primary-foreground text-sm font-medium shadow-md hover:shadow-lg hover:scale-105 transition-all"
            >
              <Sparkles className="h-4 w-4" />
              {t("pi.talkToPi")}
            </motion.button>
            <Link to="/integrer" className="mb-4 sm:mb-5 -mt-2 inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-primary">
              <Network className="h-3.5 w-3.5" />{t("integrateNetwork.homeLink")}
            </Link>

            <GuidedPathways persona={persona} userName={userName} userId={currentUser.id} isOrgRep={isOrgRep} onActionSelected={(prompt) => {
              if (prompt) {
                openPiPanel();
                setPrefillPrompt(prompt);
              }
            }} />
          </motion.div>
        </div>
      )}

      <div className={cn("max-w-[960px] mx-auto px-3 sm:px-4 pb-8 space-y-5 sm:space-y-6", isPiOpen && "pt-4")}>
        {currentUser.id && <PendingActions userId={currentUser.id} />}
        {showLegacyPathways && <PathwayCards persona={persona} progress={progress} steps={steps} />}
        {currentUser.id && (
          <>
            <OpportunitiesPanel asDigest showMapLink initialCount={3} />
            <DigestSections userId={currentUser.id} />
            <div>
              <div className="flex items-center gap-2 mb-3">
                <h2 className="text-base font-semibold text-foreground">{t("uiHomeFeed.myTaskBoard")}</h2>
                <HintTooltip {...HINTS.tooltips.taskBoard} />
              </div>
              <MyTaskBoard userId={currentUser.id} />
            </div>
          </>
        )}
        <MilestoneJourney />
        <FollowingActivity />
      </div>
    </PageShell>
  );
}
