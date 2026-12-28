import { NewsSection } from "@/components/feed/NewsSection";
import { DigestSections } from "@/components/home/DigestSections";
import { useTranslation } from "react-i18next";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { Network, Sparkles } from "lucide-react";
import { Link } from "react-router-dom";
import { Skeleton } from "@/components/ui/skeleton";
import { PageShell } from "@/components/PageShell";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useAuth } from "@/hooks/useAuth";
import { usePiPanel } from "@/hooks/usePiPanel";
import { HomeNextTasks } from "@/components/home/HomeNextTasks";
import { useHomeProfile } from "@/hooks/useHomeProfile";
import { homeBlocks, showIntegrateLink } from "@/lib/homeLayout";
import { OpportunitiesPanel } from "@/components/opportunities/OpportunitiesPanel";
import { HomeOnboardingModules } from "@/components/home/HomeOnboardingModules";
import { PendingActions } from "@/components/home/PendingActions";
import { MyJourneys } from "@/components/home/MyJourneys";
import { Inspirations } from "@/components/home/Inspirations";
import { MyActiveQuests } from "@/components/home/MyActiveQuests";
import { MyGuildsActivity } from "@/components/home/MyGuildsActivity";
import { cn } from "@/lib/utils";

/** Sur la home, une nouvelle de plus de deux mois n'est plus une nouvelle (on en voyait de 10 mois). */
const NEWS_MAX_AGE_DAYS = 60;

/**
 * Home connectée (audit du 11/12, réordonnée par l'audit design du 26/12 : À traiter, Mes parcours, Mes quêtes,
 * raccourcis de guilde ; plus de cartes numérotées 01-03, que « Mes parcours » remplace, ni de « De votre réseau »,
 * qui doublait les nouvelles en lisant trois tables depuis l'écran) : ce qui attend la personne (« À traiter »), ses parcours en cours (« Mes
 * parcours », calculés en base), ses quêtes en cours, les opportunités, ce qui bouge dans ses guildes, le résumé du
 * jour, ses tâches et l'activité suivie (retour de PA du 11/12 : la home était trop vide).
 */
export default function HomeFeed() {
  const { t } = useTranslation();
  useDocumentTitle(t("pageTitles.home"));
  const currentUser = useCurrentUser();
  const { user: authUser } = useAuth();
  const { openPiPanel, isOpen: isPiOpen } = usePiPanel();
  // L'ordre des blocs suit ce que la personne porte (audit UX du 28/12, décision de PA).
  const { data: homeProfile } = useHomeProfile(currentUser.id || undefined);
  // Pas de « Bienvenue, Guest » pendant le chargement du profil : une ligne grise tant que le nom n'est pas là.
  const firstName = authUser?.name?.split(" ")[0] ?? null;

  return (
    <PageShell>
      <div className={cn("max-w-[960px] mx-auto px-3 sm:px-4 pb-8 space-y-5 sm:space-y-6", isPiOpen ? "pt-4" : "pt-4 sm:pt-6")}>
        {/* Une ligne d'accueil, pas un bandeau : ce qui attend la personne passe avant (audit design du 26/12). */}
        {!isPiOpen && (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            {firstName ? (
              <h1 className="text-lg sm:text-xl font-display font-semibold text-foreground">
                {t("home.welcome")}, {firstName}
              </h1>
            ) : (
              <Skeleton className="h-7 w-48" aria-hidden />
            )}
            <div className="flex items-center gap-3">
              {showIntegrateLink(homeProfile) && (
                <Link to="/integrer" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-primary">
                  <Network className="h-3.5 w-3.5" />{t("integrateNetwork.homeLink")}
                </Link>
              )}
              <button
                onClick={() => openPiPanel()}
                className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-sm font-medium text-foreground hover:bg-muted transition-colors"
              >
                <Sparkles className="h-4 w-4 text-primary" />
                {t("pi.talkToPi")}
              </button>
            </div>
          </div>
        )}

        {currentUser.id && (
          <>
            {homeBlocks(homeProfile).map((block) => {
              const uid = currentUser.id!;
              switch (block) {
                case "pending": return <PendingActions key={block} userId={uid} />;
                case "journeys": return <MyJourneys key={block} userId={uid} />;
                case "quests": return <MyActiveQuests key={block} userId={uid} />;
                case "guildShortcuts": return <HomeOnboardingModules key={block} userId={uid} guildsOnly />;
                case "opportunities": return <OpportunitiesPanel key={block} asDigest showMapLink initialCount={3} />;
                case "guildsActivity": return <MyGuildsActivity key={block} userId={uid} />;
                case "news": return <NewsSection key={block} scope="me" limit={5} maxAgeDays={NEWS_MAX_AGE_DAYS} title={t("networkNews.homeTitle")} subtitle={t("networkNews.homeSubtitle")} seeAllTo="/feed?view=following" />;
                case "digest": return <DigestSections key={block} userId={uid} />;
                // Les 5 prochaines tâches ; le tableau complet reste dans Mon espace (audit UX du 28/12).
                case "tasks": return <HomeNextTasks key={block} userId={uid} />;
                case "inspirations": return <Inspirations key={block} userId={uid} />;
                default: return null;
              }
            })}
          </>
        )}
      </div>
    </PageShell>
  );
}
