import { useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { GraduationCap, Users, Loader2, Compass, Lock, Plus } from "lucide-react";
import { UnitCoverImage } from "@/components/UnitCoverImage";
import { Badge } from "@/components/ui/badge";
import { PageShell } from "@/components/PageShell";
import { useCourses } from "@/hooks/useSupabaseData";
import { ExploreFilters, ExploreFilterValues, defaultFilters, applySortBy } from "@/components/ExploreFilters";
import { useHouseFilter } from "@/hooks/useHouseFilter";
import { useAuth } from "@/hooks/useAuth";
import { PublicExploreCTA } from "@/components/PublicExploreCTA";
import { useExploreGridDensity } from "@/pages/ExploreHub";
import { useTranslation } from "react-i18next";
import { translateTopicName } from "@/lib/entityLabels";
import { useMethodologyQuests } from "@/hooks/useMethodologyQuests";
import { useMethodologyFacets, useMethodologyList } from "@/hooks/useMethodologies";
import { MethodologyCard } from "@/components/methodology/MethodologyCard";
import { Button } from "@/components/ui/button";
import { CREATE_METHODOLOGY_HREF } from "@/lib/methodologyProposals";

export default function CoursesExplore({ bare }: { bare?: boolean }) {
  const { t } = useTranslation();
  const { gridClassName } = useExploreGridDensity();
  const [filters, setFilters] = useState<ExploreFilterValues>(defaultFilters);

  const { data: coursesData, isLoading } = useCourses();
  const { data: methodologies = [] } = useMethodologyQuests();
  // Méthodologies (entité à part, PA 2026-12-14) ; les quêtes « Méthodologie » pas encore converties restent listées.
  const { data: methodologyItems = [] } = useMethodologyList();
  const { data: methodologyFacets = [] } = useMethodologyFacets();
  const hf = useHouseFilter();
  const { session } = useAuth();
  const isLoggedIn = !!session;
  const allCourses = coursesData ?? [];

  const preFiltered = hf.applyHouseFilter(allCourses, (c) =>
    ((c as any).course_topics ?? []).map((ct: any) => ct.topic_id)
  );

  const filtered = applySortBy(preFiltered.filter((c) => {
    if (filters.level !== "all" && c.level !== filters.level) return false;
    if (filters.price === "free" && !c.is_free) return false;
    if (filters.price === "paid" && c.is_free) return false;
    if (filters.topicIds.length > 0 && !(c as any).course_topics?.some((ct: any) => filters.topicIds.includes(ct.topic_id))) return false;
    return true;
  }), filters.sortBy);

  // Les quêtes « Méthodologie » n'ont ni niveau, ni prix, ni thèmes de formation : un filtre posé les écarte.
  const noCourseFilter = filters.level === "all" && filters.price === "all" && filters.topicIds.length === 0;
  const showMethodologies = methodologies.length > 0 && noCourseFilter;
  // Les maisons choisies filtrent aussi les méthodologies ; niveau et prix n'ont pas de sens pour elles.
  const shownMethodologyItems = methodologyItems
    .filter((m) => filters.topicIds.length === 0 || m.topic_ids.some((id) => filters.topicIds.includes(id)))
    .slice(0, 6);
  const showMethodologyItems = filters.level === "all" && filters.price === "all" && shownMethodologyItems.length > 0;

  return (
    <PageShell bare={bare}>
      {!bare && (
        <div className="mb-6">
          <h1 className="font-display text-3xl font-bold flex items-center gap-2">
            <GraduationCap className="h-7 w-7 text-primary" /> {t("uiCoursesExplore.courses")}
          </h1>
          <p className="text-muted-foreground mt-1">{t("uiCoursesExplore.learnFromTheCommunitySBest")}</p>
        </div>
      )}

      {!isLoggedIn && (
        <PublicExploreCTA
          message={t("uiCoursesExplore.courseContentAndEnrollmentRequireAn")}
          className="mb-6"
        />
      )}

      <div className="mb-6">
        <ExploreFilters
          filters={filters}
          onChange={setFilters}
          config={{ showTopics: true, showLevel: true, showPrice: true }}
          houseFilter={{
            active: hf.houseFilterActive,
            onToggle: hf.setHouseFilterActive,
            hasHouses: hf.hasHouses,
            topicNames: hf.topicNames,
            myTopicIds: hf.myTopicIds,
          }}
          universeMode={hf.universeMode}
          onUniverseModeChange={hf.setUniverseMode}
        />
      </div>

      <section className="mb-8" aria-labelledby="methodology-entities-title">
        <div className="flex flex-wrap items-end justify-between gap-2 mb-3">
          <div>
            <h2 id="methodology-entities-title" className="font-display text-lg font-semibold flex items-center gap-2">
              <Compass className="h-5 w-5 text-primary" /> {t("methodologies.title")}
            </h2>
            <p className="text-sm text-muted-foreground">{t("methodologies.exploreSubtitle")}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="ghost" asChild><Link to={CREATE_METHODOLOGY_HREF}><Plus className="h-4 w-4 mr-1" />{t("methodologies.propose")}</Link></Button>
            <Button size="sm" variant="outline" asChild><Link to="/methodologies">{t("methodologies.seeAll")}</Link></Button>
          </div>
        </div>
        {showMethodologyItems && (
          <div className={gridClassName}>
            {shownMethodologyItems.map((m) => <MethodologyCard key={m.id} item={m} facets={methodologyFacets} />)}
          </div>
        )}
      </section>

      {showMethodologies && (
        <section className="mb-8" aria-labelledby="methodologies-title">
          <h2 id="methodologies-title" className="font-display text-lg font-semibold flex items-center gap-2">
            <Compass className="h-5 w-5 text-primary" /> {t("methodologyQuests.title")}
          </h2>
          <p className="text-sm text-muted-foreground mb-3">{t("methodologyQuests.subtitle")}</p>
          <div className={gridClassName}>
            {methodologies.map((quest) => (
              <Link key={quest.id} to={`/quests/${quest.id}`} className="group block rounded-xl border border-border bg-card overflow-hidden hover:shadow-md hover:border-primary/30 transition-all">
                <UnitCoverImage type="QUEST" imageUrl={quest.cover_image_url} name={quest.title} height="h-40" />
                <div className="p-4">
                  <div className="flex items-center gap-2 mb-2">
                    <Badge className="bg-cyan-500/10 text-cyan-700 border-0 text-xs">{t("methodologyQuests.badge")}</Badge>
                    {quest.access_mode === "members" && (
                      <Badge variant="outline" className="text-[10px] gap-1"><Lock className="h-3 w-3" />{t("methodologyQuests.membersOnly")}</Badge>
                    )}
                  </div>
                  <h3 className="font-display font-semibold line-clamp-2 mb-1">{quest.title}</h3>
                  {quest.guild_name && <p className="text-xs text-muted-foreground">{quest.guild_name}</p>}
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {isLoading && <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>}

      {!isLoading && filtered.length === 0 && <p className="text-muted-foreground">{t("uiCoursesExplore.noCoursesMatchYourFilters")}</p>}

      <div className={gridClassName}>
        {filtered.map((course, i) => {
          const cTopics = ((course as any).course_topics ?? []).map((ct: any) => ct.topics).filter(Boolean);
          const enrollCount = (course as any).course_enrollments?.length ?? 0;
          return (
            <motion.div key={course.id} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
              <Link to={isLoggedIn ? `/courses/${course.id}` : "/login"} className="group block rounded-xl border border-border bg-card overflow-hidden hover:shadow-md hover:border-primary/30 transition-all">
                <UnitCoverImage type="COURSE" imageUrl={course.cover_image_url} name={course.title} height="h-40" />
                <div className="p-4">
                  <div className="flex items-center gap-2 mb-2">
                    {course.is_free ? (
                      <Badge className="bg-primary/10 text-primary border-0 text-xs">{t("uiCoursesExplore.free")}</Badge>
                    ) : (
                      <Badge className="bg-primary/10 text-primary border-0 text-xs">€{course.price_amount}</Badge>
                    )}
                    {course.level && <Badge variant="outline" className="text-[10px] capitalize">{course.level.toLowerCase()}</Badge>}
                  </div>
                  <h3 className="font-display font-semibold line-clamp-2 mb-1">{course.title}</h3>
                  {!isLoggedIn && (
                    <p className="text-[10px] text-muted-foreground italic">{t("uiCoursesExplore.logInToEnroll")}</p>
                  )}
                  {isLoggedIn && (
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span></span>
                      <div className="flex items-center gap-3">
                        <span className="flex items-center gap-1"><Users className="h-3 w-3" />{enrollCount}</span>
                      </div>
                    </div>
                  )}
                  {cTopics.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-2">
                      {cTopics.slice(0, 5).map((topic: any) => <Badge key={topic.id} variant="secondary" className="text-[10px]">{translateTopicName(topic.name, t)}</Badge>)}
                      {cTopics.length > 5 && <Badge variant="secondary" className="text-[10px] text-muted-foreground">+{cTopics.length - 5}</Badge>}
                    </div>
                  )}
                </div>
              </Link>
            </motion.div>
          );
        })}
      </div>
    </PageShell>
  );
}
