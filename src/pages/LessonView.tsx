import { useTranslation } from "react-i18next";
import { useParams, Link } from "react-router-dom";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, CheckCircle, Lock, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { PageShell } from "@/components/PageShell";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useToast } from "@/hooks/use-toast";
import ReactMarkdown from "react-markdown";
import { supabase } from "@/integrations/supabase/client";
import {
  useCourseById, useCourseOutline, useLessonById, useCourseEnrollment, useLessonCompletions,
} from "@/hooks/useEntityQueries";

export default function LessonView() {
  const { t } = useTranslation();
  const { courseId, lessonId } = useParams<{ courseId: string; lessonId: string }>();
  const currentUser = useCurrentUser();
  const userId = currentUser.id || undefined;
  const { toast } = useToast();
  const qc = useQueryClient();
  const [saving, setSaving] = useState(false);

  const { data: course, isLoading: courseLoading } = useCourseById(courseId);
  const { data: outline } = useCourseOutline(courseId);
  // La base ne sert le contenu qu'à qui y a droit : une leçon absente ici est verrouillée ou inexistante.
  const { data: lesson, isLoading: lessonLoading } = useLessonById(lessonId);
  const { data: enrollment } = useCourseEnrollment(courseId, userId);
  const { data: completedIds } = useLessonCompletions(enrollment ? courseId : undefined, userId);

  if (courseLoading || lessonLoading) return <PageShell><p>{t("uiCourseDetail.loading")}</p></PageShell>;
  const lessons = outline ?? [];
  const listed = lessons.some((l) => l.id === lessonId);
  if (!course || !listed) return <PageShell><p>{t("uiLessonView.lessonNotFound")}</p></PageShell>;

  if (!lesson || lesson.course_id !== course.id) {
    return (
      <PageShell>
        <div className="text-center py-20">
          <Lock className="h-12 w-12 text-muted-foreground/40 mx-auto mb-4" />
          <h2 className="font-display text-xl font-semibold mb-2">{t("uiLessonView.thisLessonIsLocked")}</h2>
          <p className="text-muted-foreground mb-4">
            {course.is_free ? t("uiLessonView.enrollInThisFreeCourseTo") : t("uiLessonView.purchaseToUnlock", { price: course.price_amount })}
          </p>
          <Button asChild><Link to={`/courses/${course.id}`}>{t("uiLessonView.goToCourse")}</Link></Button>
        </div>
      </PageShell>
    );
  }

  const currentIndex = lessons.findIndex((l) => l.id === lesson.id);
  const prevLesson = currentIndex > 0 ? lessons[currentIndex - 1] : null;
  const nextLesson = currentIndex < lessons.length - 1 ? lessons[currentIndex + 1] : null;
  const isCompleted = !!completedIds?.has(lesson.id);
  const progress = Number(enrollment?.progress_percent ?? 0);

  // L'avancement et la date de fin sont recalculés par la base à partir des leçons terminées.
  const markComplete = async () => {
    if (!enrollment || isCompleted || !userId || saving) return;
    setSaving(true);
    const { error } = await supabase.from("lesson_completions").insert({ user_id: userId, lesson_id: lesson.id, course_id: course.id });
    setSaving(false);
    if (error) { toast({ title: t("uiLessonView.saveFailed"), variant: "destructive" }); return; }
    const willFinish = (completedIds?.size ?? 0) + 1 >= lessons.length;
    qc.invalidateQueries({ queryKey: ["lesson-completions", course.id] });
    qc.invalidateQueries({ queryKey: ["course-enrollment", course.id] });
    qc.invalidateQueries({ queryKey: ["my-enrollments"] });
    if (willFinish) toast({ title: t("uiLessonView.courseCompleted"), description: t("uiLessonView.congratulationsOnFinishingTheCourse") });
    else toast({ title: t("uiLessonView.lessonCompleted") });
  };

  // Extract YouTube embed URL
  const getEmbedUrl = (url: string) => {
    const match = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([^&\s]+)/);
    if (match) return `https://www.youtube.com/embed/${match[1]}`;
    const vimeoMatch = url.match(/vimeo\.com\/(\d+)/);
    if (vimeoMatch) return `https://player.vimeo.com/video/${vimeoMatch[1]}`;
    return null;
  };

  return (
    <PageShell>
      <div className="flex items-center justify-between mb-4">
        <Button variant="ghost" size="sm" asChild>
          <Link to={`/courses/${course.id}`}><ArrowLeft className="h-4 w-4 mr-1" /> {course.title}</Link>
        </Button>
        <span className="text-sm text-muted-foreground">{t("uiLessonView.lessonOf", { n: currentIndex + 1, total: lessons.length })}</span>
      </div>

      {enrollment && (
        <div className="mb-6">
          <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
            <span>{t("uiLessonView.courseProgress")}</span>
            <span>{Math.round(progress)}%</span>
          </div>
          <Progress value={progress} className="h-2" />
        </div>
      )}

      <div className="max-w-3xl mx-auto">
        <h1 className="font-display text-2xl font-bold mb-2">{lesson.title}</h1>

        {/* Video embed */}
        {lesson.video_url && (
          <div className="mb-6">
            {(() => {
              const embedUrl = getEmbedUrl(lesson.video_url);
              if (embedUrl) {
                return (
                  <div className="aspect-video rounded-xl overflow-hidden border border-border">
                    <iframe src={embedUrl} className="w-full h-full" allowFullScreen allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" />
                  </div>
                );
              }
              return (
                <a href={lesson.video_url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 text-primary hover:underline">
                  <Video className="h-4 w-4" /> {t("uiLessonView.watchVideo")}
                </a>
              );
            })()}
          </div>
        )}

        {/* Content */}
        <article className="prose prose-sm max-w-none dark:prose-invert">
          <ReactMarkdown>{lesson.content_markdown ?? ""}</ReactMarkdown>
        </article>

        {/* Actions */}
        <div className="flex items-center justify-between mt-8 pt-6 border-t border-border">
          <div>
            {prevLesson && (
              <Button variant="outline" size="sm" asChild>
                <Link to={`/courses/${course.id}/lessons/${prevLesson.id}`}><ArrowLeft className="h-4 w-4 mr-1" /> {prevLesson.title}</Link>
              </Button>
            )}
          </div>
          <div className="flex items-center gap-3">
            {enrollment && !isCompleted && (
              <Button variant="outline" size="sm" onClick={markComplete} disabled={saving}>
                <CheckCircle className="h-4 w-4 mr-1" /> {t("uiLessonView.markAsCompleted")}
              </Button>
            )}
            {isCompleted && (
              <Badge className="bg-success/10 text-success-foreground border-0"><CheckCircle className="h-3.5 w-3.5 mr-1" /> {t("uiLessonView.completed")}</Badge>
            )}
            {nextLesson && (
              <Button size="sm" asChild>
                <Link to={`/courses/${course.id}/lessons/${nextLesson.id}`}>{t("uiLessonView.nextLesson")} <ArrowRight className="h-4 w-4 ml-1" /></Link>
              </Button>
            )}
          </div>
        </div>
      </div>
    </PageShell>
  );
}
