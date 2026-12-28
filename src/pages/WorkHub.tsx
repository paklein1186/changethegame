import { useState, useRef, useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { useSearchParams, Link } from "react-router-dom";
import { Briefcase, FileEdit, Plus, ListTodo, Calendar, Lightbulb, Scale, GraduationCap, Coins, Star, Bot } from "lucide-react";
import { AssistantTab } from "@/components/work/AssistantTab";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { type TabDefinition } from "@/components/SortableTabsList";
import { cn } from "@/lib/utils";
import { SPACE_GROUPS, assistantPendingCount } from "@/lib/spaceTabs";
import { usePendingActions } from "@/hooks/usePendingActions";
import { useAuth } from "@/hooks/useAuth";
import { TabGroupsRow } from "@/components/common/TabGroupsRow";
import { MyTerritoriesList } from "@/components/work/MyTerritoriesList";

const isAdminRole = (role: string | null | undefined) => ["ADMIN", "OWNER"].includes(String(role ?? "").toUpperCase());
import { PageShell } from "@/components/PageShell";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { usePersona } from "@/hooks/usePersona";
import { SectionBanner, HintTooltip, EmptyHint, HINTS } from "@/components/onboarding/ContextualHint";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { motion } from "framer-motion";
import { Compass, Zap, Building2, Shield, Sparkles } from "lucide-react";
import { useUserQuestParticipations, useUserServices, useMyDrafts, useUserGuildMemberships } from "@/hooks/useEntityQueries";
import { useUserPinnedQuests } from "@/hooks/useUserPinnedQuests";
import { QuestStarButton } from "@/components/QuestStarButton";
import { useWorkCompanies } from "@/hooks/useWorkCompanies";
import { Skeleton } from "@/components/ui/skeleton";
import MyBookings from "./MyBookings";
import MyRequests from "./MyRequests";
import MyAvailability from "./MyAvailability";
import MyCourses from "./MyCourses";
import { ProfileMethodologies } from "@/components/profile/ProfileMethodologies";
import { WorkTasksTab } from "@/components/work/WorkTasksTab";
import { WorkCalendarTab } from "@/components/work/WorkCalendarTab";
import { ContributionsDashboard } from "@/components/ocu/ContributionsDashboard";
import { MonOVNPanel } from "@/components/home/MonOVNPanel";
import { MyServicesPanel } from "@/components/MyServicesPanel";
import { WalletTab } from "@/components/WalletTab";
import { ReferralsSection } from "@/components/space/ReferralsSection";
import { StarredExcerptsList } from "@/pages/MyStarredExcerpts";
import { resolveTab } from "@/lib/tabAliases";

import questPattern from "@/assets/patterns/quest-pattern.jpg";
import guildPattern from "@/assets/patterns/guild-pattern.jpg";
import servicePattern from "@/assets/patterns/service-pattern.jpg";
import companyPattern from "@/assets/patterns/company-pattern.jpg";

/** Small thumbnail with fallback pattern */
function Thumb({ src, fallback, alt }: { src?: string | null; fallback: string; alt: string }) {
  return (
    <div className="w-14 h-14 rounded-lg overflow-hidden shrink-0 bg-muted">
      <img
        src={src || fallback}
        alt={alt}
        className="w-full h-full object-cover"
        loading="lazy"
      />
    </div>
  );
}

export default function WorkHub() {
  const { t } = useTranslation();
  useDocumentTitle(t("pageTitles.work"));
  const [searchParams, setSearchParams] = useSearchParams();
  // Un ancien nom (?tab=guilds, ovn…) mène à l'onglet qui le contient, un nom inconnu aux tâches (src/lib/tabAliases.ts).
  const tab = resolveTab("work", searchParams.get("tab")).tab;
  const setTab = (t: string) => setSearchParams({ tab: t });
  const currentUser = useCurrentUser();
  const { label, persona } = usePersona();

  const { data: myQuests, isLoading: questsLoading } = useUserQuestParticipations(currentUser.id || undefined);
  const { data: myServices } = useUserServices(currentUser.id || undefined);
  const { data: drafts, isLoading: draftsLoading } = useMyDrafts(currentUser.id || undefined, tab === "drafts");
  const { data: myGuilds, isLoading: guildsLoading } = useUserGuildMemberships(currentUser.id || undefined);
  const { data: myCompanies, isLoading: companiesLoading } = useWorkCompanies(currentUser.id || undefined);
  const teamsLoading = guildsLoading || companiesLoading;
  const { data: pinnedQuests } = useUserPinnedQuests(currentUser.id || undefined);
  const pinnedSet = useMemo(() => new Set((pinnedQuests || []).map((p) => p.quest_id)), [pinnedQuests]);
  const pinnedAtMap = useMemo(() => {
    const m = new Map<string, string>();
    (pinnedQuests || []).forEach((p) => m.set(p.quest_id, p.pinned_at));
    return m;
  }, [pinnedQuests]);

  const questsList = myQuests || [];
  const sortedQuestsList = useMemo(() => {
    const arr = [...questsList];
    arr.sort((a: any, b: any) => {
      const ap = pinnedSet.has(a.quest_id) ? 1 : 0;
      const bp = pinnedSet.has(b.quest_id) ? 1 : 0;
      if (ap !== bp) return bp - ap;
      if (ap === 1) {
        return new Date(pinnedAtMap.get(b.quest_id)!).getTime() - new Date(pinnedAtMap.get(a.quest_id)!).getTime();
      }
      const at = new Date(a.quests?.updated_at || a.quests?.created_at || 0).getTime();
      const bt = new Date(b.quests?.updated_at || b.quests?.created_at || 0).getTime();
      return bt - at;
    });
    return arr;
  }, [questsList, pinnedSet, pinnedAtMap]);
  const ideasList = sortedQuestsList.filter((qp: any) => (qp.quests?.quest_nature as string) === "IDEA");
  const nonIdeaQuests = sortedQuestsList.filter((qp: any) => (qp.quests?.quest_nature as string) !== "IDEA");
  const servicesList = myServices || [];
  const guildsList = myGuilds || [];
  const companiesList = myCompanies || [];
  const teamsList = [...guildsList.map((g: any) => ({ ...g, _type: "guild" })), ...companiesList.map((c: any) => ({ ...c, _type: "company" }))];
  const totalDrafts = (drafts?.quests?.length || 0) + (drafts?.guilds?.length || 0) + (drafts?.services?.length || 0);


  return (
    <PageShell>
      <div className="mb-6">
        <h1 className="font-display text-3xl font-bold flex items-center gap-2">
          <Briefcase className="h-7 w-7 text-primary" /> {t("work.title")}
        </h1>
        <p className="text-muted-foreground mt-1">{t("work.subtitle")}</p>
      </div>

      <SectionBanner {...HINTS.banners.work} />
      <Tabs value={tab} onValueChange={setTab}>
        {(() => {
          const workTabs: TabDefinition[] = [
            { value: "tasks", label: <><ListTodo className="h-3.5 w-3.5 sm:mr-1" /> <span className="hidden sm:inline">{t("tabs.tasks")}</span><HintTooltip {...HINTS.tooltips.workTasks} /></> },
            { value: "quests", label: <><span className="hidden sm:inline">{t("work.myQuests")}</span><span className="sm:hidden">{t("explore.quests")}</span> ({nonIdeaQuests.length})</> },
            { value: "ideas", label: <><Lightbulb className="h-3.5 w-3.5 sm:mr-1" /> <span className="hidden sm:inline">{t("uiWorkHub.ideas")}</span> ({ideasList.length})<HintTooltip {...HINTS.tooltips.workIdeas} /></> },
            { value: "teams", label: <><span className="hidden sm:inline">{t("tabs.myEntities")}</span><span className="sm:hidden">{t("tabs.teams")}</span> ({teamsList.length})<HintTooltip {...HINTS.tooltips.workTeams} /></> },
            { value: "services", label: <><span className="hidden sm:inline">{t("work.services")}</span><span className="sm:hidden">{t("tabs.services")}</span> ({servicesList.length})</> },
            { value: "bookings", label: <>{t("tabs.bookings")}<HintTooltip {...HINTS.tooltips.workBookings} /></> },
            { value: "calendar", label: <><Calendar className="h-3.5 w-3.5 sm:mr-1" /> <span className="hidden sm:inline">{t("uiWorkHub.calendar")}</span></> },
            { value: "courses", label: <><GraduationCap className="h-3.5 w-3.5 sm:mr-1" /> <span className="hidden sm:inline">{t("work.courses")}</span></> },
            { value: "wallet", label: <><Coins className="h-3.5 w-3.5 sm:mr-1" /> <span className="hidden sm:inline">{t("work.wallet")}</span></> },
            { value: "contributions", label: <><Scale className="h-3.5 w-3.5 sm:mr-1" /> <span className="hidden sm:inline">{t("uiWorkHub.contributions")}</span></> },
            { value: "starred", label: <><Star className="h-3.5 w-3.5 sm:mr-1" /> <span className="hidden sm:inline">{t("work.starred")}</span></> },
            { value: "drafts", label: <>{t("tabs.drafts")} ({drafts ? totalDrafts : "…"})</> },
            { value: "assistant", label: <><Bot className="h-3.5 w-3.5 sm:mr-1" /> <span className="hidden sm:inline">{t("assistantTab.tab")}</span></> },
          ];
          return <SpaceTabsList tabs={workTabs} active={tab} onSelect={setTab} />;
        })()}

        {/* ── Tasks ── */}
        <TabsContent value="tasks">
          <WorkTasksTab />
        </TabsContent>

        {/* ── Quests ── */}
        <TabsContent value="quests">
          {questsLoading && <WorkListLoading />}
          {!questsLoading && nonIdeaQuests.length === 0 && (
            <EmptyHint {...HINTS.empty.workQuests} persona={persona} />
          )}
          <div className="grid gap-3 md:grid-cols-2">
            {nonIdeaQuests.map((qp: any, i: number) => (
              <motion.div key={qp.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }} className="relative">
                <Link to={`/quests/${qp.quest_id}`} className="flex gap-3 rounded-xl border border-border bg-card p-4 hover:border-primary/30 transition-all">
                  <Thumb src={qp.quests?.cover_image_url} fallback={questPattern} alt={qp.quests?.title || t("uiWorkHub.quest")} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <h3 className="font-display font-semibold truncate">{qp.quests?.title}</h3>
                      <span className="flex items-center gap-1 text-xs font-semibold text-primary shrink-0"><Zap className="h-3 w-3" /> {qp.quests?.reward_xp}</span>
                    </div>
                    <div className="flex gap-2 mt-2">
                      <Badge variant="secondary" className="text-[11px] capitalize">{qp.role.toLowerCase()}</Badge>
                      <Badge variant="outline" className="text-[11px] capitalize">{qp.status.toLowerCase()}</Badge>
                      {qp.quests?.company_id && <Badge className="bg-accent text-accent-foreground border-0 text-[11px]"><Building2 className="h-2.5 w-2.5 mr-0.5" />{t("uiWorkHub.client")}</Badge>}
                    </div>
                  </div>
                </Link>
                {currentUser.id && (
                  <div className="absolute top-2 right-2 bg-background/80 backdrop-blur rounded-md">
                    <QuestStarButton
                      questId={qp.quest_id}
                      pinned={pinnedSet.has(qp.quest_id)}
                      scope="user"
                      userId={currentUser.id}
                      invalidateKeys={[["user-pinned-quests", currentUser.id]]}
                    />
                  </div>
                )}
              </motion.div>
            ))}
          </div>
        </TabsContent>

        {/* ── Ideas ── */}
        <TabsContent value="ideas">
          {questsLoading && <WorkListLoading />}
          {!questsLoading && ideasList.length === 0 && (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <Lightbulb className="h-10 w-10 text-muted-foreground/40 mb-3" />
              <p className="text-muted-foreground mb-4">{t("uiWorkHub.noIdeasYetCreateAQuest")}</p>
              <Button asChild><Link to="/quests/new"><Plus className="h-4 w-4 mr-1" /> {t("uiWorkHub.createIdea")}</Link></Button>
            </div>
          )}
          <div className="grid gap-3 md:grid-cols-2">
            {ideasList.map((qp: any, i: number) => (
              <motion.div key={qp.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
                <Link to={`/quests/${qp.quest_id}`} className="flex gap-3 rounded-xl border border-warning/30 bg-warning/5 p-4 hover:border-warning/50 transition-all">
                  <Thumb src={qp.quests?.cover_image_url} fallback={questPattern} alt={qp.quests?.title || t("uiWorkHub.idea")} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between mb-1">
                      <h3 className="font-display font-semibold truncate">{qp.quests?.title}</h3>
                      <Badge variant="outline" className="text-[11px] text-warning-foreground border-warning/30 shrink-0 gap-1">
                        <Lightbulb className="h-2.5 w-2.5" /> {t("uiWorkHub.idea")}
                      </Badge>
                    </div>
                    <p className="text-sm text-muted-foreground line-clamp-1 mt-1">{qp.quests?.description}</p>
                  </div>
                </Link>
              </motion.div>
            ))}
          </div>
        </TabsContent>

        {/* ── Équipes : guildes et organisations (pods masqués, décision de PA du 2026-12-15) ── */}
        <TabsContent value="teams">
          <div className="flex justify-end mb-3">
            <Button size="sm" variant="outline" asChild><Link to="/me/companies"><Building2 className="h-4 w-4 mr-1" /> {t("work.createOrganisation")}</Link></Button>
          </div>
          {teamsLoading && teamsList.length === 0 && <WorkListLoading />}
          {!teamsLoading && teamsList.length === 0 && (
            <EmptyHint {...HINTS.empty.workTeams} persona={persona} />
          )}
          <div className="grid gap-3 md:grid-cols-2">
            {teamsList.map((item: any, i: number) => {
              const isGuild = item._type === "guild";
              const name = isGuild ? item.guilds?.name : item.company?.name;
              const id = isGuild ? item.guild_id : item.companyId;
              const route = isGuild ? `/guilds/${id}` : `/companies/${id}`;
              const TypeIcon = isGuild ? Shield : Building2;
              const typeLabel = isGuild ? label("guild.label_singular") : label("company.label_singular");
              const role = item.role;
              const imgSrc = isGuild ? item.guilds?.logo_url : item.company?.logo_url;
              const fallback = isGuild ? guildPattern : companyPattern;
              if (!name) return null;
              return (
                <motion.div key={`${item._type}-${id}`} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}
                  className="flex gap-3 rounded-xl border border-border bg-card p-4 hover:border-primary/30 transition-all">
                  <Link to={route} className="shrink-0" tabIndex={-1} aria-hidden="true"><Thumb src={imgSrc} fallback={fallback} alt="" /></Link>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <TypeIcon className="h-4 w-4 text-primary shrink-0" />
                      <h3 className="font-display font-semibold truncate"><Link to={route} className="hover:text-primary">{name}</Link></h3>
                    </div>
                    <div className="flex gap-2 mt-2">
                      <Badge variant="secondary" className="text-[11px]">{typeLabel}</Badge>
                      <Badge variant="outline" className="text-[11px] capitalize">{role?.toLowerCase()}</Badge>
                    </div>
                    {/* Raccourcis pour qui administre (audit UX du 28/12) : réglages, partenaires, prochaines étapes, financement. */}
                    {isAdminRole(role) && (
                      <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs">
                        <Link to={isGuild ? `/guilds/${id}/settings` : `/companies/${id}/settings`} className="font-medium text-primary hover:underline">{t("work.shortcuts.settings")}</Link>
                        {!isGuild && <Link to={`/companies/${id}?tab=partnerships`} className="font-medium text-primary hover:underline">{t("work.shortcuts.partners")}</Link>}
                        {!isGuild && <Link to={`/organizations/${id}/next-steps`} className="font-medium text-primary hover:underline">{t("work.shortcuts.nextSteps")}</Link>}
                        {!isGuild && <Link to="/ecosystem?tab=funding" className="font-medium text-primary hover:underline">{t("work.shortcuts.funding")}</Link>}
                      </div>
                    )}
                  </div>
                </motion.div>
              );
            })}
          </div>
          {currentUser.id && <MyTerritoriesList userId={currentUser.id} />}
        </TabsContent>

        {/* ── Services : créer, modifier, activer ; disponibilités juste en dessous ── */}
        <TabsContent value="services">
          {currentUser.id && (
            <div className="space-y-8">
              {/* Les compétences deviennent des services : le parcours /competences n'était relié qu'à l'inscription. */}
              <Link to="/competences" className="flex items-center gap-3 rounded-xl border border-dashed border-border p-4 hover:border-primary/40 hover:bg-muted/40 transition-colors">
                <Sparkles className="h-5 w-5 shrink-0 text-primary" />
                <span className="text-sm text-muted-foreground">{t("work.addSkillsHint")}</span>
                <span className="ml-auto shrink-0 text-sm font-medium text-primary">{t("work.addSkills")}</span>
              </Link>
              <MyServicesPanel userId={currentUser.id} />
              <section aria-labelledby="work-availability">
                <h2 id="work-availability" className="font-display text-lg font-semibold mb-3">{t("work.availability")}</h2>
                <MyAvailability bare />
              </section>
              {/* Ce que la personne offre aussi : les méthodologies qu'elle pratique ou garde (PA, 2026-12-14). */}
              <ProfileMethodologies userId={currentUser.id} isOwner />
            </div>
          )}
        </TabsContent>

        {/* ── Contributions ── */}
        <TabsContent value="contributions">
          <div className="space-y-6">
            {currentUser.id && <MonOVNPanel userId={currentUser.id} />}
            <ContributionsDashboard />
          </div>
        </TabsContent>

        <TabsContent value="wallet">
          <div className="space-y-6">
            <WalletTab />
            {currentUser.id && <ReferralsSection userId={currentUser.id} />}
          </div>
        </TabsContent>

        <TabsContent value="starred"><StarredExcerptsList /></TabsContent>

        <TabsContent value="assistant">{currentUser.id && <AssistantTab userId={currentUser.id} />}</TabsContent>

        {/* ── Drafts ── */}
        <TabsContent value="drafts">
          {draftsLoading && <WorkListLoading />}
          {!draftsLoading && totalDrafts === 0 && <p className="text-muted-foreground">{t("uiWorkHub.noDrafts")}</p>}
          <div className="space-y-6">
            {(drafts?.quests || []).length > 0 && (
              <div>
                <h2 className="font-display font-semibold text-lg mb-3 flex items-center gap-2"><FileEdit className="h-4 w-4" /> {t("tabs.questDrafts")}</h2>
                <div className="grid gap-3 md:grid-cols-2">
                  {(drafts?.quests || []).map((q: any, i: number) => (
                    <motion.div key={q.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
                      <Link to={`/quests/${q.id}`} className="flex gap-3 rounded-xl border border-warning/30 bg-warning/5 p-4 hover:border-warning/50 transition-all">
                        <Thumb src={q.cover_image_url} fallback={questPattern} alt={q.title} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between mb-1">
                            <h3 className="font-display font-semibold truncate">{q.title}</h3>
                            <Badge variant="outline" className="text-[11px] text-warning-foreground border-warning/30 shrink-0">{t("uiWorkHub.draft")}</Badge>
                          </div>
                          <p className="text-sm text-muted-foreground line-clamp-1">{q.description}</p>
                        </div>
                      </Link>
                    </motion.div>
                  ))}
                </div>
              </div>
            )}
            {(drafts?.guilds || []).length > 0 && (
              <div>
                <h2 className="font-display font-semibold text-lg mb-3 flex items-center gap-2"><FileEdit className="h-4 w-4" /> {t("tabs.guildDrafts")}</h2>
                <div className="grid gap-3 md:grid-cols-2">
                  {(drafts?.guilds || []).map((g: any, i: number) => (
                    <motion.div key={g.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
                      <Link to={`/guilds/${g.id}`} className="flex gap-3 rounded-xl border border-warning/30 bg-warning/5 p-4 hover:border-warning/50 transition-all">
                        <Thumb src={g.logo_url} fallback={guildPattern} alt={g.name} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between mb-1">
                            <h3 className="font-display font-semibold truncate">{g.name}</h3>
                            <Badge variant="outline" className="text-[11px] text-warning-foreground border-warning/30 shrink-0">{t("uiWorkHub.draft")}</Badge>
                          </div>
                          <p className="text-sm text-muted-foreground line-clamp-1">{g.description}</p>
                        </div>
                      </Link>
                    </motion.div>
                  ))}
                </div>
              </div>
            )}
            {(drafts?.services || []).length > 0 && (
              <div>
                <h2 className="font-display font-semibold text-lg mb-3 flex items-center gap-2"><FileEdit className="h-4 w-4" /> {t("tabs.serviceDrafts")}</h2>
                <div className="grid gap-3 md:grid-cols-2">
                  {(drafts?.services || []).map((s: any, i: number) => (
                    <motion.div key={s.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
                      <Link to={`/services/${s.id}`} className="flex gap-3 rounded-xl border border-warning/30 bg-warning/5 p-4 hover:border-warning/50 transition-all">
                        <Thumb src={s.image_url} fallback={servicePattern} alt={s.title} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between mb-1">
                            <h3 className="font-display font-semibold truncate">{s.title}</h3>
                            <Badge variant="outline" className="text-[11px] text-warning-foreground border-warning/30 shrink-0">{t("uiWorkHub.draft")}</Badge>
                          </div>
                          <p className="text-sm text-muted-foreground line-clamp-1">{s.description}</p>
                        </div>
                      </Link>
                    </motion.div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </TabsContent>

        <TabsContent value="courses">
          <MyCourses bare />
        </TabsContent>
        <TabsContent value="bookings">
          <div className="space-y-8">
            <MyBookings bare />
            <MyRequests bare />
          </div>
        </TabsContent>
        <TabsContent value="calendar"><WorkCalendarTab /></TabsContent>
      </Tabs>
    </PageShell>
  );
}


function WorkListLoading() {
  return <div className="grid gap-3 md:grid-cols-2" aria-busy="true">
    <Skeleton className="h-24 w-full rounded-lg" />
    <Skeleton className="h-24 w-full rounded-lg" />
  </div>;
}

/** Libellés des sous-onglets : du texte, jamais une icône seule (8 onglets n'avaient qu'une icône sur téléphone). */
const SUB_TAB_LABELS: Record<string, string> = {
  tasks: "tabs.tasks", quests: "work.myQuests", ideas: "uiWorkHub.ideas", drafts: "tabs.drafts", teams: "tabs.myEntities",
  services: "work.services", bookings: "tabs.bookings", calendar: "uiWorkHub.calendar", courses: "work.courses",
  wallet: "work.wallet", contributions: "uiWorkHub.contributions", starred: "work.starred", assistant: "assistantTab.tab",
};

/**
 * Six onglets, puis les sous-onglets du groupe choisi (src/lib/spaceTabs.ts). Les libellés des sous-onglets restent
 * ceux d'avant ; le contenu reste rangé par `?tab=`.
 */
function SpaceTabsList({ tabs, active, onSelect }: { tabs: TabDefinition[]; active: string; onSelect: (tab: string) => void }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  // Même cache que « À traiter » sur la home : propositions de l'assistant et besoins supposés.
  const { data: pendingActions } = usePendingActions(user?.id);
  const waiting = assistantPendingCount(pendingActions);
  const present = new Set(tabs.map((d) => d.value));
  const groups = SPACE_GROUPS.map((g) => ({
    key: g.key, label: t(`spaceGroups.${g.key}`), tabs: g.tabs,
    ...(g.key === "assistant" ? { badge: waiting, badgeLabel: t("assistantTab.pendingBadge", { count: waiting }) } : {}),
  }));
  const subLabels = Object.fromEntries(
    Object.entries(SUB_TAB_LABELS).filter(([key]) => present.has(key)).map(([key, label]) => [key, t(label)]),
  );
  return (
    <div className="mb-6">
      <TabGroupsRow groups={groups} subLabels={subLabels} active={active} onSelect={onSelect} ariaLabel={t("work.title")} />
    </div>
  );
}
