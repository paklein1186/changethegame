import { useState } from "react";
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
import { showIntegrateLink } from "@/lib/homeLayout";
import { useHomeWidgets } from "@/hooks/useHomeWidgets";
import { useStaggeredCount } from "@/hooks/useStaggeredCount";
import { homeLayoutKnown } from "@/lib/homeLoading";
import { addWidget, defaultWidgets, missingWidgets, moveWidget, removeWidget, toggleWidgetSize, type HomeWidget, type WidgetId } from "@/lib/homeWidgets";
import { MyAgentsStrip } from "@/components/work/MyAgentsStrip";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, LayoutGrid, Maximize2, Minimize2, Plus, X } from "lucide-react";

/** Widgets qui ont déjà leur propre carte. */
const FRAMELESS = new Set<WidgetId>(["agents", "pending", "opportunities"]);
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
  const { data: homeProfile, isLoading: profileLoading } = useHomeProfile(currentUser.id || undefined);
  // Tableau de bord (décision de PA, 28/12) : l'arrangement enregistré, sinon l'ordre selon le profil.
  const { saved: savedWidgets, isLoading: widgetsLoading, save: saveWidgets } = useHomeWidgets(currentUser.id || undefined);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<HomeWidget[] | null>(null);
  const widgets = draft ?? savedWidgets ?? defaultWidgets(homeProfile);
  // Chargement étalé (src/lib/homeLoading.ts) : l'arrangement d'abord, puis les widgets un par un dans son ordre.
  const layoutKnown = !!draft || homeLayoutKnown(widgetsLoading, savedWidgets, profileLoading);
  const mounted = useStaggeredCount(widgets.length, layoutKnown);
  const placeholder = <Skeleton className="h-24 w-full rounded-xl" aria-hidden />;
  // Grille souple (PA, 28/12) : une demi-largeur prend la moitié de la ligne et s'élargit seule sans voisine ;
  // un widget vide est masqué et ne laisse pas de trou.
  const sizeClass = (size: "half" | "full") => (size === "full" ? "w-full" : "w-full md:w-auto md:grow md:basis-[calc(50%-0.75rem)]");
  // En « Personnaliser », la vraie taille : une demi-largeur reste une demi-largeur, sinon le bouton semble sans effet.
  const editSizeClass = (size: "half" | "full") => (size === "full" ? "w-full" : "w-full md:w-[calc(50%-0.75rem)]");
  // Seule sur sa ligne (pas de demi-largeur juste avant ou après) : elle s'élargira à l'affichage.
  const halfAlone = (i: number) => widgets[i].size === "half" && widgets[i - 1]?.size !== "half" && widgets[i + 1]?.size !== "half";
  const finishEditing = async () => {
    try {
      if (draft) await saveWidgets(draft);
      setDraft(null);
      setEditing(false);
      toast.success(t("homeWidgets.saved"));
    } catch {
      toast.error(t("homeWidgets.saveFailed"));
    }
  };
  const renderWidget = (id: WidgetId, i: number) => {
    if (i >= mounted) return placeholder;
    const uid = currentUser.id!;
    switch (id) {
      case "pending": return <PendingActions userId={uid} />;
      case "journeys": return <MyJourneys userId={uid} />;
      case "quests": return <MyActiveQuests userId={uid} />;
      case "guildShortcuts": return <HomeOnboardingModules userId={uid} guildsOnly />;
      case "opportunities": return <OpportunitiesPanel asDigest showMapLink initialCount={3} />;
      case "guildsActivity": return <MyGuildsActivity userId={uid} />;
      case "news": return <NewsSection scope="me" limit={5} maxAgeDays={NEWS_MAX_AGE_DAYS} title={t("networkNews.homeTitle")} subtitle={t("networkNews.homeSubtitle")} seeAllTo="/feed?view=following" />;
      case "digest": return <DigestSections userId={uid} />;
      // Les 5 prochaines tâches ; le tableau complet reste dans Mon espace (audit UX du 28/12).
      case "nextTasks": return <HomeNextTasks userId={uid} />;
      case "inspirations": return <Inspirations userId={uid} />;
      case "agents": return <MyAgentsStrip userId={uid} />;
      default: return null;
    }
  };
  // Pas de « Bienvenue, Guest » pendant le chargement du profil : une ligne grise tant que le nom n'est pas là.
  const firstName = authUser?.name?.split(" ")[0] ?? null;

  return (
    <PageShell>
      <div className={cn("max-w-[1120px] mx-auto px-3 sm:px-4 pb-10 space-y-6 sm:space-y-8", isPiOpen ? "pt-4" : "pt-4 sm:pt-6")}>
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
              {editing ? (
                <>
                  <Button type="button" size="sm" variant="ghost" onClick={() => { setDraft(null); setEditing(false); }}>{t("homeWidgets.cancel")}</Button>
                  <Button type="button" size="sm" onClick={() => void finishEditing()}>{t("homeWidgets.done")}</Button>
                </>
              ) : (
                <Button type="button" size="sm" variant="outline" className="gap-1.5 rounded-full" onClick={() => setEditing(true)}>
                  <LayoutGrid className="h-4 w-4" />{t("homeWidgets.customize")}
                </Button>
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
          <section aria-label={t("homeWidgets.label")} className="flex flex-wrap gap-5 sm:gap-6">
            {widgets.map((w, i) => editing ? (
              <div key={w.id} className={cn("rounded-2xl border-2 border-dashed border-border bg-card/60 p-4", editSizeClass(w.size))}>
                <div className="flex flex-wrap items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{t(`homeWidgets.names.${w.id}`)}</p>
                    <p className="text-xs text-muted-foreground">{t(`homeWidgets.desc.${w.id}`)}</p>
                    <p className="mt-1.5 hidden text-xs md:block">
                      <span className="rounded-full bg-muted px-2 py-0.5 font-medium text-foreground">{t(w.size === "half" ? "homeWidgets.sizeHalf" : "homeWidgets.sizeFull")}</span>
                      {halfAlone(i) && <span className="ml-2 text-muted-foreground">{t("homeWidgets.halfAlone")}</span>}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button type="button" size="icon" variant="ghost" className="h-9 w-9" disabled={i === 0} aria-label={t("homeWidgets.up", { name: t(`homeWidgets.names.${w.id}`) })}
                      onClick={() => setDraft(moveWidget(widgets, i, -1))}><ArrowUp className="h-4 w-4" /></Button>
                    <Button type="button" size="icon" variant="ghost" className="h-9 w-9" disabled={i === widgets.length - 1} aria-label={t("homeWidgets.down", { name: t(`homeWidgets.names.${w.id}`) })}
                      onClick={() => setDraft(moveWidget(widgets, i, 1))}><ArrowDown className="h-4 w-4" /></Button>
                    <Button type="button" size="icon" variant="ghost" className="hidden h-9 w-9 md:inline-flex" aria-label={t(w.size === "full" ? "homeWidgets.makeHalf" : "homeWidgets.makeFull")}
                      title={t(w.size === "full" ? "homeWidgets.makeHalf" : "homeWidgets.makeFull")}
                      onClick={() => setDraft(toggleWidgetSize(widgets, w.id))}>{w.size === "full" ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}</Button>
                    <Button type="button" size="icon" variant="ghost" className="h-9 w-9 text-destructive" aria-label={t("homeWidgets.remove", { name: t(`homeWidgets.names.${w.id}`) })}
                      onClick={() => setDraft(removeWidget(widgets, w.id))}><X className="h-4 w-4" /></Button>
                  </div>
                </div>
              </div>
            ) : FRAMELESS.has(w.id) ? (
              <div key={w.id} className={cn("min-w-0 empty:hidden", sizeClass(w.size))}>{renderWidget(w.id, i)}</div>
            ) : (
              // Une carte par widget, aérée ; vide (rien à montrer), elle disparaît.
              <div key={w.id} className={cn("min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-6 empty:hidden", sizeClass(w.size))}>
                {renderWidget(w.id, i)}
              </div>
            ))}
            {editing && (
              <div className="w-full space-y-3 rounded-2xl border border-border bg-muted/40 p-4 sm:p-5">
                <h2 className="font-display font-semibold">{t("homeWidgets.addTitle")}</h2>
                {missingWidgets(widgets).length === 0 ? <p className="text-sm text-muted-foreground">{t("homeWidgets.allAdded")}</p> : (
                  <ul className="grid gap-2 sm:grid-cols-2">
                    {missingWidgets(widgets).map((id) => (
                      <li key={id}>
                        <button type="button" onClick={() => setDraft(addWidget(widgets, id))}
                          className="flex w-full items-start gap-3 rounded-xl border border-border bg-card p-3 text-left hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                          <Plus className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                          <span><span className="block text-sm font-medium">{t(`homeWidgets.names.${id}`)}</span><span className="block text-xs text-muted-foreground">{t(`homeWidgets.desc.${id}`)}</span></span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <button type="button" onClick={() => setDraft(defaultWidgets(homeProfile))} className="text-xs text-muted-foreground underline hover:text-foreground">{t("homeWidgets.reset")}</button>
              </div>
            )}
          </section>
        )}
      </div>
    </PageShell>
  );
}
