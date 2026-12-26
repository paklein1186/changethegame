import { useParams, Link, useNavigate } from "react-router-dom";
import { euros } from "@/lib/euros";
import { motion } from "framer-motion";
import {
  ArrowLeft, GraduationCap, Clock, Users, Hash, MapPin, Play, Lock,
  Eye, CheckCircle, Pencil, BookOpen,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { PageShell } from "@/components/PageShell";
import { ShareLinkButton } from "@/components/ShareLinkButton";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useToast } from "@/hooks/use-toast";
import { useCourseById, useCourseOutline, useCourseEnrollment, useCourseEnrollmentCount, useLessonCompletions, usePublicProfile } from "@/hooks/useEntityQueries";
import { supabase } from "@/integrations/supabase/client";
import { autoFollowEntity } from "@/hooks/useFollow";
import { useQueryClient } from "@tanstack/react-query";
import { XpLevelBadge } from "@/components/XpLevelBadge";
import { computeLevelFromXp } from "@/lib/xpCreditsConfig";
import { useTranslation } from "react-i18next";
import { translateTopicName } from "@/lib/entityLabels";
import { signupFor } from "@/lib/signupFor";

export default function CourseDetail() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const { data: course, isLoading } = useCourseById(id);
  const { data: lessons } = useCourseOutline(id);
  const currentUser = useCurrentUser();
  const { toast } = useToast();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const { data: enrollment } = useCourseEnrollment(id, currentUser.id || undefined);
  const { data: enrollCount } = useCourseEnrollmentCount(id);
  const { data: completedIds } = useLessonCompletions(enrollment ? id : undefined, currentUser.id || undefined);
  const { data: creator } = usePublicProfile(course?.owner_user_id ?? undefined);

  const courseTopics = (course as any)?.course_topics?.map((ct: any) => ct.topics).filter(Boolean) || [];
  const courseTerritories = (course as any)?.course_territories?.map((ct: any) => ct.territories).filter(Boolean) || [];

  if (isLoading) return <PageShell><p>{t("uiCourseDetail.loading")}</p></PageShell>;
  if (!course) return <PageShell><p>{t("uiCourseDetail.courseNotFound")}</p></PageShell>;

  const lessonsList = lessons || [];
  const isCreator = course.owner_user_id === currentUser.id;
  const isEnrolled = !!enrollment;
  const canAccess = isEnrolled || isCreator || course.is_free;
  const isDone = (lessonId: string) => !!completedIds?.has(lessonId);

  const handleEnroll = async () => {
    // Sans compte, l'inscription échouait sur un toast rouge : on passe par l'inscription, retour ici ensuite.
    if (!currentUser.id) { navigate(signupFor(`/courses/${course.id}`)); return; }
    const { error } = await supabase.from("course_enrollments").insert({
      course_id: course.id, user_id: currentUser.id, progress_percent: 0,
    });
    if (error) { toast({ title: t("uiCourseDetail.failedToEnroll"), variant: "destructive" }); return; }
    autoFollowEntity(currentUser.id, "COURSE", course.id);
    qc.invalidateQueries({ queryKey: ["course-enrollment", id] });
    toast({ title: t("uiCourseDetail.enrolled") });
    if (lessonsList.length > 0) navigate(`/courses/${course.id}/lessons/${lessonsList[0].id}`);
  };

  const handleBuy = async () => {
    if (!currentUser.id) { navigate(signupFor(`/courses/${course.id}`)); return; }
    try {
      const { data: checkoutData, error: checkoutErr } = await supabase.functions.invoke("course-checkout", {
        body: { courseId: course.id },
      });
      if (checkoutErr || !checkoutData?.url) {
        toast({ title: t("uiCourseDetail.paymentError"), description: checkoutErr?.message || t("uiCourseDetail.couldNotStartCheckout"), variant: "destructive" });
        return;
      }
      window.open(checkoutData.url, "_blank");
      toast({ title: t("uiCourseDetail.completePaymentInTheNewTab") });
    } catch {
      toast({ title: t("uiCourseDetail.paymentError"), description: t("uiCourseDetail.couldNotStartCheckout"), variant: "destructive" });
    }
  };

  // Reprendre à la première leçon non terminée (la première si tout est fait, pour revoir).
  const resumeLesson = lessonsList.find((l) => !isDone(l.id)) ?? lessonsList[0];
  const continueLesson = resumeLesson ? `/courses/${course.id}/lessons/${resumeLesson.id}` : undefined;

  return (
    <PageShell>
      <Button variant="ghost" size="sm" onClick={() => navigate(-1)} className="mb-4">
        <ArrowLeft className="h-4 w-4 mr-1" /> {t("uiCourseDetail.back")}
      </Button>

      {course.cover_image_url && (
        <div className="w-full h-48 md:h-64 rounded-xl overflow-hidden mb-6">
          <img src={course.cover_image_url} alt="" className="w-full h-full object-cover" />
        </div>
      )}

      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mb-8">
        <div className="flex flex-col md:flex-row md:items-start gap-4 mb-4">
          <div className="flex-1">
            <div className="flex items-center gap-2 mb-2">
              {course.is_free ? (
                <Badge className="bg-success/10 text-success-foreground border-0">{t("uiCourseDetail.free")}</Badge>
              ) : (
                <Badge className="bg-primary/10 text-primary border-0">{euros(course.price_amount)}</Badge>
              )}
              {course.level && <Badge variant="outline" className="capitalize">{course.level.toLowerCase()}</Badge>}
              {!course.is_published && <Badge variant="outline" className="text-warning-foreground border-warning/30">{t("uiCourseDetail.draft")}</Badge>}
            </div>
            <h1 className="font-display text-3xl font-bold mb-1">{course.title}</h1>
            <div className="flex items-center gap-4 text-sm text-muted-foreground mt-3">
              {creator && <span>{t("uiCourseDetail.by")} <Link to={`/users/${creator.user_id}`} className="text-primary hover:underline">{creator.name}</Link></span>}
              {creator?.xp != null && <XpLevelBadge level={computeLevelFromXp(creator.xp)} compact />}
              <span className="flex items-center gap-1"><Users className="h-3.5 w-3.5" />{t("uiCourseDetail.learnerCount", { count: enrollCount ?? 0 })}</span>
              <span className="flex items-center gap-1"><BookOpen className="h-3.5 w-3.5" />{t("uiCourseDetail.lessonCount", { count: lessonsList.length })}</span>
            </div>
          </div>

          <div className="flex flex-col gap-2 shrink-0">
            <ShareLinkButton entityType="course" entityId={course.id} entityName={course.title} />
            {isCreator && (
              <Button size="sm" variant="outline" asChild>
                <Link to={`/courses/${course.id}/edit`}><Pencil className="h-4 w-4 mr-1" /> {t("uiCourseDetail.editCourse")}</Link>
              </Button>
            )}
            {!isCreator && !isEnrolled && course.is_free && (
              <Button onClick={handleEnroll}><GraduationCap className="h-4 w-4 mr-1" /> {t("uiCourseDetail.enrollForFree")}</Button>
            )}
            {!isCreator && !isEnrolled && !course.is_free && (
              <Button onClick={handleBuy}><GraduationCap className="h-4 w-4 mr-1" /> {t("uiCourseDetail.buyCourseFor", { price: euros(course.price_amount) })}</Button>
            )}
            {isEnrolled && continueLesson && (
              <Button asChild><Link to={continueLesson}><Play className="h-4 w-4 mr-1" /> {t("uiCourseDetail.continueLearning")}</Link></Button>
            )}
            {isEnrolled && enrollment && (
              <div className="w-48">
                <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
                  <span>{t("uiCourseDetail.progress")}</span>
                  <span>{Math.round(Number(enrollment.progress_percent))}%</span>
                </div>
                <Progress value={Number(enrollment.progress_percent)} className="h-2" />
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 mt-2">
          {courseTopics.map((topic: any) => <Badge key={topic.id} variant="secondary" className="text-xs"><Hash className="h-3 w-3 mr-0.5" />{translateTopicName(topic.name, t)}</Badge>)}
          {courseTerritories.map((t: any) => <Badge key={t.id} variant="outline" className="text-xs"><MapPin className="h-3 w-3 mr-0.5" />{t.name}</Badge>)}
        </div>
      </motion.div>

      <div className="grid gap-8 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <h2 className="font-display text-lg font-semibold mb-3">{t("uiCourseDetail.aboutThisCourse")}</h2>
          <div className="prose prose-sm max-w-none text-foreground/80 whitespace-pre-line">{course.description}</div>
        </div>

        <div>
          <h2 className="font-display text-lg font-semibold mb-3">{t("uiCourseDetail.lessons")}{lessonsList.length})</h2>
          <div className="space-y-2">
            {lessonsList.map((lesson, i) => {
              const canView = canAccess || lesson.is_preview;
              return (
                <div key={lesson.id} className={`rounded-lg border p-3 transition-all ${canView ? "border-border bg-card hover:border-primary/30" : "border-border/50 bg-muted/30"}`}>
                  {canView ? (
                    <Link to={`/courses/${course.id}/lessons/${lesson.id}`} className="block">
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-muted-foreground w-5 shrink-0">{i + 1}.</span>
                        {isDone(lesson.id) ? <CheckCircle className="h-4 w-4 text-success-foreground shrink-0" /> : lesson.is_preview ? <Eye className="h-4 w-4 text-muted-foreground shrink-0" /> : <Play className="h-4 w-4 text-primary shrink-0" />}
                        <span className="text-sm font-medium flex-1">{lesson.title}</span>
                        {lesson.is_preview && !isEnrolled && <Badge variant="outline" className="text-[11px]">{t("uiCourseDetail.preview")}</Badge>}
                      </div>
                    </Link>
                  ) : (
                    <div className="flex items-center gap-2 opacity-60">
                      <span className="text-xs text-muted-foreground w-5 shrink-0">{i + 1}.</span>
                      <Lock className="h-4 w-4 text-muted-foreground shrink-0" />
                      <span className="text-sm font-medium flex-1">{lesson.title}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </PageShell>
  );
}
