import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { GraduationCap, Plus, BookOpen, Play, CheckCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageShell } from "@/components/PageShell";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useMyCourses, useMyEnrollments } from "@/hooks/useEntityQueries";

export default function MyCourses({ bare }: { bare?: boolean }) {
  const { t } = useTranslation();
  const currentUser = useCurrentUser();
  const userId = currentUser.id || undefined;

  // J'enseigne : les formations dont je suis l'auteur (seul l'auteur peut les modifier).
  const { data: teachCourses = [] } = useMyCourses(userId);
  // J'apprends : mes inscriptions, gratuites ou payées (le webhook inscrit après paiement).
  const { data: enrollments = [] } = useMyEnrollments(userId);
  const myEnrollments = enrollments.filter((e) => e.courses);

  return (
    <PageShell bare={bare}>
      {!bare && (
        <div className="flex items-center justify-between mb-6">
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <GraduationCap className="h-6 w-6 text-primary" /> {t("uiMyCourses.myCourses")}
          </h1>
          <Button asChild><Link to="/courses/new"><Plus className="h-4 w-4 mr-1" /> {t("uiMyCourses.createCourse")}</Link></Button>
        </div>
      )}

      <Tabs defaultValue="teach">
        <TabsList className="mb-4">
          <TabsTrigger value="teach">{t("uiMyCourses.iTeach")}{teachCourses.length})</TabsTrigger>
          <TabsTrigger value="learn">{t("uiMyCourses.iLearn")}{myEnrollments.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="teach">
          {bare && (
            <div className="flex justify-end mb-3">
              <Button size="sm" asChild><Link to="/courses/new"><Plus className="h-4 w-4 mr-1" /> {t("uiMyCourses.createCourse")}</Link></Button>
            </div>
          )}
          {teachCourses.length === 0 && (
            <div className="text-center py-12">
              <GraduationCap className="h-10 w-10 text-muted-foreground/40 mx-auto mb-3" />
              <p className="text-muted-foreground mb-3">{t("uiMyCourses.youHavenTCreatedAnyCourses")}</p>
              <Button size="sm" asChild><Link to="/courses/new"><Plus className="h-4 w-4 mr-1" /> {t("uiMyCourses.createYourFirstCourse")}</Link></Button>
            </div>
          )}
          <div className="grid gap-4 md:grid-cols-2">
            {teachCourses.map((course, i) => {
              const lessonCount = course.lessons?.length ?? 0;
              return (
                <motion.div key={course.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
                  <Link to={`/courses/${course.id}/edit`} className="block rounded-xl border border-border bg-card overflow-hidden hover:shadow-md hover:border-primary/30 transition-all">
                    {course.cover_image_url && <div className="h-28 overflow-hidden"><img src={course.cover_image_url} alt="" className="w-full h-full object-cover" /></div>}
                    <div className="p-4">
                      <div className="flex items-center gap-2 mb-1">
                        {course.is_published ? (
                          <Badge className="bg-success/10 text-success-foreground border-0 text-[11px]">{t("uiMyCourses.published")}</Badge>
                        ) : (
                          <Badge variant="outline" className="text-[11px] text-warning-foreground border-warning/30">{t("uiMyCourses.draft")}</Badge>
                        )}
                        {course.is_free ? <Badge variant="secondary" className="text-[11px]">{t("uiMyCourses.free")}</Badge> : <Badge className="bg-primary/10 text-primary border-0 text-[11px]">€{course.price_amount}</Badge>}
                      </div>
                      <h3 className="font-display font-semibold">{course.title}</h3>
                      <div className="flex items-center gap-3 text-xs text-muted-foreground mt-2">
                        <span className="flex items-center gap-1"><BookOpen className="h-3 w-3" />{t("uiCourseDetail.lessonCount", { count: lessonCount })}</span>
                      </div>
                    </div>
                  </Link>
                </motion.div>
              );
            })}
          </div>
        </TabsContent>

        <TabsContent value="learn">
          {myEnrollments.length === 0 && (
            <div className="text-center py-12">
              <BookOpen className="h-10 w-10 text-muted-foreground/40 mx-auto mb-3" />
              <p className="text-muted-foreground mb-3">{t("uiMyCourses.youHavenTEnrolledInAny")}</p>
              <Button size="sm" variant="outline" asChild><Link to="/explore?tab=courses">{t("uiMyCourses.browseCourses")}</Link></Button>
            </div>
          )}
          <div className="grid gap-4 md:grid-cols-2">
            {myEnrollments.map((enrollment, i) => {
              const course = enrollment.courses!;
              const progress = Number(enrollment.progress_percent ?? 0);
              return (
                <motion.div key={enrollment.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
                  <div className="rounded-xl border border-border bg-card overflow-hidden">
                    {course.cover_image_url && <div className="h-24 overflow-hidden"><img src={course.cover_image_url} alt="" className="w-full h-full object-cover" /></div>}
                    <div className="p-4">
                      <h3 className="font-display font-semibold mb-2">{course.title}</h3>
                      <div className="flex items-center justify-between text-xs text-muted-foreground mb-2">
                        <span>{t("uiMyCourses.progress")}</span>
                        <span>{Math.round(progress)}%</span>
                      </div>
                      <Progress value={progress} className="h-2 mb-3" />
                      <Button size="sm" asChild className="w-full">
                        <Link to={`/courses/${course.id}`}>
                          {enrollment.completed_at ? <><CheckCircle className="h-4 w-4 mr-1" /> {t("uiMyCourses.reviewCourse")}</> : <><Play className="h-4 w-4 mr-1" /> {t("uiMyCourses.continue")}</>}
                        </Link>
                      </Button>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        </TabsContent>
      </Tabs>
    </PageShell>
  );
}
