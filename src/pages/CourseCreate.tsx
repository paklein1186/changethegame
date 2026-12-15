import { useTranslation } from "react-i18next";
import { useState } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft, Save, Plus, Trash2, GraduationCap, Eye, Video, BookOpen, ChevronDown, ChevronUp,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SearchableTagPicker } from "@/components/SearchableTagPicker";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PageShell } from "@/components/PageShell";
import { usePlanExtraGate } from "@/components/plans/PlanExtraDialog";
import { ImageUpload } from "@/components/ImageUpload";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useToast } from "@/hooks/use-toast";
import { CourseLevel } from "@/types/enums";
import { supabase } from "@/integrations/supabase/client";
import { notifyEntityFollowersAndMembers } from "@/lib/notifyEntityActivity";
import { notifText } from "@/lib/notificationText";
import { useCourseById, useLessonsForCourse } from "@/hooks/useEntityQueries";
import { useTopics, useTerritories, useMyGuildMemberships, useMyCompanies } from "@/hooks/useSupabaseData";

type Provider = "self" | "guild" | "company";
type CourseRow = NonNullable<ReturnType<typeof useCourseById>["data"]>;
type LessonRow = NonNullable<ReturnType<typeof useLessonsForCourse>["data"]>[number];

/** Création (`/courses/new`) et modification (`/courses/:id/edit`) d'une formation, enregistrée en base. */
export default function CourseCreate() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const currentUser = useCurrentUser();
  const { data: course, isLoading } = useCourseById(id);

  if (id && isLoading) return <PageShell><p>{t("uiCourseDetail.loading")}</p></PageShell>;
  if (id && !course) return <PageShell><p>{t("uiCourseDetail.courseNotFound")}</p></PageShell>;
  // La base refuse toute modification par une autre personne que l'auteur : on ne montre pas un formulaire inutile.
  if (course && course.owner_user_id !== currentUser.id) {
    return (
      <PageShell>
        <p className="mb-4">{t("uiCourseCreate.onlyAuthor")}</p>
        <Button asChild variant="outline"><Link to={`/courses/${course.id}`}>{t("uiLessonView.goToCourse")}</Link></Button>
      </PageShell>
    );
  }
  return <CourseForm key={course?.id ?? "new"} course={course ?? null} />;
}

function CourseForm({ course }: { course: CourseRow | null }) {
  const { t } = useTranslation();
  const isEdit = !!course;
  // Formations créées : la base refuse au-delà du plan ; on propose alors de payer en crédits.
  const courseGate = usePlanExtraGate("course", { lazy: true });
  const currentUser = useCurrentUser();
  const { toast } = useToast();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const { data: topics = [] } = useTopics();
  const { data: territories = [] } = useTerritories();
  const { data: guildMemberships = [] } = useMyGuildMemberships();
  const { data: companyMemberships = [] } = useMyCompanies();
  const { data: lessons = [] } = useLessonsForCourse(course?.id);

  // Une formation ne se rattache qu'à une guilde ou une organisation que l'on administre (la base le vérifie aussi).
  const adminGuilds = guildMemberships
    .filter((m) => m.role === "ADMIN" && m.guilds)
    .map((m) => m.guilds as { id: string; name: string });
  const adminCompanies = companyMemberships
    .filter((m) => ["ADMIN", "OWNER"].includes(String(m.role).toUpperCase()) && m.companies)
    .map((m) => m.companies as { id: string; name: string });

  const [title, setTitle] = useState(course?.title ?? "");
  const [description, setDescription] = useState(course?.description ?? "");
  const [coverImageUrl, setCoverImageUrl] = useState<string | undefined>(course?.cover_image_url ?? undefined);
  const [isFree, setIsFree] = useState(course?.is_free ?? true);
  const [priceAmount, setPriceAmount] = useState(course?.price_amount != null ? String(course.price_amount) : "");
  const [level, setLevel] = useState<string>(course?.level ?? CourseLevel.BEGINNER);
  const [providerType, setProviderType] = useState<Provider>(
    course?.owner_guild_id ? "guild" : course?.owner_company_id ? "company" : "self",
  );
  const [providerGuildId, setProviderGuildId] = useState(course?.owner_guild_id ?? "");
  const [providerCompanyId, setProviderCompanyId] = useState(course?.owner_company_id ?? "");
  const [selectedTopics, setSelectedTopics] = useState<string[]>(
    () => (course?.course_topics ?? []).map((ct) => ct.topic_id),
  );
  const [selectedTerritories, setSelectedTerritories] = useState<string[]>(
    () => (course?.course_territories ?? []).map((ct) => ct.territory_id),
  );
  const [saving, setSaving] = useState(false);
  const [isPublished, setIsPublished] = useState(course?.is_published ?? false);

  const [lessonDialogOpen, setLessonDialogOpen] = useState(false);
  const [editingLesson, setEditingLesson] = useState<LessonRow | null>(null);
  const [lesTitle, setLesTitle] = useState("");
  const [lesContent, setLesContent] = useState("");
  const [lesVideoUrl, setLesVideoUrl] = useState("");
  const [lesIsPreview, setLesIsPreview] = useState(false);

  const toggle = (setter: React.Dispatch<React.SetStateAction<string[]>>) => (value: string) =>
    setter((p) => (p.includes(value) ? p.filter((x) => x !== value) : [...p, value]));

  const fail = (message?: string) =>
    toast({ title: t("uiCourseCreate.saveFailed"), description: message, variant: "destructive" });

  const refreshCourse = (courseId: string) => {
    qc.invalidateQueries({ queryKey: ["course", courseId] });
    qc.invalidateQueries({ queryKey: ["lessons", courseId] });
    qc.invalidateQueries({ queryKey: ["course-outline", courseId] });
    qc.invalidateQueries({ queryKey: ["my-created-courses"] });
  };

  const guildId = providerType === "guild" ? providerGuildId || null : null;
  const companyId = providerType === "company" ? providerCompanyId || null : null;

  const replaceLinks = async (courseId: string) => {
    await supabase.from("course_topics").delete().eq("course_id", courseId);
    await supabase.from("course_territories").delete().eq("course_id", courseId);
    if (selectedTopics.length) {
      const { error } = await supabase.from("course_topics").insert(selectedTopics.map((topic_id) => ({ course_id: courseId, topic_id })));
      if (error) return error;
    }
    if (selectedTerritories.length) {
      const { error } = await supabase.from("course_territories").insert(selectedTerritories.map((territory_id) => ({ course_id: courseId, territory_id })));
      if (error) return error;
    }
    return null;
  };

  const handleSave = async () => {
    if (!title.trim() || saving) return;
    if (!isFree && !(Number(priceAmount) > 0)) { fail(t("uiCourseCreate.priceRequired")); return; }
    setSaving(true);
    const fields = {
      title: title.trim(),
      description: description.trim() || null,
      cover_image_url: coverImageUrl || null,
      is_free: isFree,
      price_amount: isFree ? null : Number(priceAmount),
      price_currency: "EUR",
      level,
      owner_type: guildId ? "GUILD" : companyId ? "COMPANY" : "USER",
      owner_guild_id: guildId,
      owner_company_id: companyId,
    };
    try {
      if (course) {
        const { error } = await supabase.from("courses").update(fields).eq("id", course.id);
        if (error) { fail(error.message); return; }
        const linkError = await replaceLinks(course.id);
        if (linkError) { fail(linkError.message); return; }
        refreshCourse(course.id);
        toast({ title: t("uiCourseCreate.courseUpdated") });
        return;
      }
      const { data, error } = await supabase
        .from("courses")
        .insert({ ...fields, owner_user_id: currentUser.id, is_published: false })
        .select("id")
        .single();
      if (error && courseGate.handleError(error, handleSave)) return;
      if (error || !data) { fail(error?.message); return; }
      const linkError = await replaceLinks(data.id);
      if (linkError) fail(linkError.message);
      qc.invalidateQueries({ queryKey: ["my-created-courses"] });
      toast({ title: t("uiCourseCreate.courseCreated") });
      navigate(`/courses/${data.id}/edit`, { replace: true });
    } finally {
      setSaving(false);
    }
  };

  // Les abonnés sont prévenus à la publication : un brouillon ne s'ouvre qu'à son auteur.
  const notifyPublished = (courseId: string) => {
    const courseTitle = title.trim();
    const deepLinkUrl = `/courses/${courseId}`;
    const guild = adminGuilds.find((g) => g.id === course?.owner_guild_id);
    const company = adminCompanies.find((c) => c.id === course?.owner_company_id);
    if (guild) {
      notifyEntityFollowersAndMembers({
        entityType: "GUILD", entityId: guild.id, entityName: guild.name, actorUserId: currentUser.id,
        notifType: "FOLLOWED_ENTITY_NEW_COURSE", deepLinkUrl,
        text: notifText("courseInEntity", { course: courseTitle, entity: guild.name }),
      });
    } else if (company) {
      notifyEntityFollowersAndMembers({
        entityType: "COMPANY", entityId: company.id, entityName: company.name, actorUserId: currentUser.id,
        notifType: "FOLLOWED_ENTITY_NEW_COURSE", deepLinkUrl,
        text: notifText("courseInEntity", { course: courseTitle, entity: company.name }),
      });
    } else {
      notifyEntityFollowersAndMembers({
        entityType: "USER", entityId: currentUser.id, entityName: currentUser.name || "", actorUserId: currentUser.id,
        notifType: "FOLLOWED_USER_NEW_COURSE", deepLinkUrl, followersOnly: true,
        text: notifText("courseByUser", { course: courseTitle, actor: currentUser.name || "" }),
      });
    }
  };

  const handlePublish = async () => {
    if (!course) return;
    const publish = !isPublished;
    if (publish && lessons.length === 0) { toast({ title: t("uiCourseCreate.addAtLeastOneLessonBefore"), variant: "destructive" }); return; }
    if (publish && (!course.title?.trim() || !course.description?.trim())) {
      toast({ title: t("uiCourseCreate.titleAndDescriptionAreRequired"), variant: "destructive" });
      return;
    }
    const { error } = await supabase.from("courses").update({ is_published: publish }).eq("id", course.id);
    if (error) { fail(error.message); return; }
    setIsPublished(publish);
    refreshCourse(course.id);
    if (publish) notifyPublished(course.id);
    toast({ title: publish ? t("uiCourseCreate.coursePublished") : t("uiCourseCreate.courseUnpublished") });
  };

  const openLessonDialog = (lesson?: LessonRow) => {
    setEditingLesson(lesson ?? null);
    setLesTitle(lesson?.title ?? "");
    setLesContent(lesson?.content_markdown ?? "");
    setLesVideoUrl(lesson?.video_url ?? "");
    setLesIsPreview(lesson?.is_preview ?? false);
    setLessonDialogOpen(true);
  };

  const saveLesson = async () => {
    if (!lesTitle.trim() || !course) return;
    const fields = {
      title: lesTitle.trim(),
      content_markdown: lesContent,
      video_url: lesVideoUrl.trim() || null,
      is_preview: lesIsPreview,
    };
    const { error } = editingLesson
      ? await supabase.from("lessons").update(fields).eq("id", editingLesson.id)
      : await supabase.from("lessons").insert({
          ...fields,
          course_id: course.id,
          position: lessons.reduce((max, l) => Math.max(max, l.position + 1), 0),
        });
    if (error) { fail(error.message); return; }
    refreshCourse(course.id);
    if (editingLesson) qc.invalidateQueries({ queryKey: ["lesson", editingLesson.id] });
    setLessonDialogOpen(false);
    toast({ title: editingLesson ? t("uiCourseCreate.lessonUpdated") : t("uiCourseCreate.lessonAdded") });
  };

  const deleteLesson = async (lesson: LessonRow) => {
    if (!course || !window.confirm(t("uiCourseCreate.confirmDeleteLesson", { title: lesson.title }))) return;
    const { error } = await supabase.from("lessons").delete().eq("id", lesson.id);
    if (error) { fail(error.message); return; }
    refreshCourse(course.id);
    toast({ title: t("uiCourseCreate.lessonRemoved") });
  };

  const moveLesson = async (index: number, direction: "up" | "down") => {
    if (!course) return;
    const swapIdx = direction === "up" ? index - 1 : index + 1;
    if (swapIdx < 0 || swapIdx >= lessons.length) return;
    // On renumérote toute la liste : d'anciennes leçons peuvent partager la même position.
    const ordered = [...lessons];
    [ordered[index], ordered[swapIdx]] = [ordered[swapIdx], ordered[index]];
    const changed = ordered.map((l, i) => ({ id: l.id, position: i })).filter((l, i) => ordered[i].position !== l.position);
    for (const l of changed) {
      const { error } = await supabase.from("lessons").update({ position: l.position }).eq("id", l.id);
      if (error) { fail(error.message); break; }
    }
    refreshCourse(course.id);
  };

  return (
    <PageShell>
      {courseGate.dialog}
      <Button variant="ghost" size="sm" asChild className="mb-4">
        <Link to={course ? `/courses/${course.id}` : "/work?tab=courses"}><ArrowLeft className="h-4 w-4 mr-1" /> {t("uiCourseCreate.back")}</Link>
      </Button>

      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
        <div className="flex items-center justify-between mb-6">
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <GraduationCap className="h-6 w-6 text-primary" /> {isEdit ? t("uiCourseCreate.editCourse") : t("uiCourseCreate.createCourse")}
          </h1>
          {course && (
            <Button variant={isPublished ? "outline" : "default"} onClick={handlePublish}>
              {isPublished ? t("uiCourseCreate.unpublish") : t("uiCourseCreate.publishCourse")}
            </Button>
          )}
        </div>

        <div className="grid gap-8 lg:grid-cols-2">
          <div className="space-y-5">
            <div><label className="text-sm font-medium mb-1 block">{t("uiCourseCreate.title")}</label><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("uiCourseCreate.courseTitle")} maxLength={120} /></div>
            <ImageUpload label={t("uiCourseCreate.coverImage")} currentImageUrl={coverImageUrl} onChange={setCoverImageUrl} aspectRatio="16/9" description={t("uiCourseCreate.wideCoverRecommended1200600")} />
            <div><label className="text-sm font-medium mb-1 block">{t("uiCourseCreate.description")}</label><Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder={t("uiCourseCreate.courseDescriptionSupportsMarkdown")} className="resize-none min-h-[150px]" /></div>

            <div className="flex items-center justify-between">
              <label className="text-sm font-medium">{t("uiCourseCreate.freeCourse")}</label>
              <Switch checked={isFree} onCheckedChange={setIsFree} />
            </div>
            {!isFree && (
              <div className="grid grid-cols-2 gap-3">
                <div><label className="text-sm font-medium mb-1 block">{t("uiCourseCreate.price")}</label><Input type="number" value={priceAmount} onChange={(e) => setPriceAmount(e.target.value)} min={0} step={0.01} /></div>
              </div>
            )}

            <div><label className="text-sm font-medium mb-1 block">{t("uiCourseCreate.level")}</label>
              <Select value={level} onValueChange={setLevel}>
                <SelectTrigger><SelectValue placeholder={t("uiCourseCreate.selectLevel")} /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={CourseLevel.BEGINNER}>{t("uiCourseCreate.beginner")}</SelectItem>
                  <SelectItem value={CourseLevel.INTERMEDIATE}>{t("uiCourseCreate.intermediate")}</SelectItem>
                  <SelectItem value={CourseLevel.ADVANCED}>{t("uiCourseCreate.advanced")}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <label className="text-sm font-medium mb-1 block">{t("uiCourseCreate.provider")}</label>
              <Select value={providerType} onValueChange={(v) => setProviderType(v as Provider)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="self">{t("uiCourseCreate.asMyself")}</SelectItem>
                  {adminGuilds.length > 0 && <SelectItem value="guild">{t("uiCourseCreate.underAGuild")}</SelectItem>}
                  {adminCompanies.length > 0 && <SelectItem value="company">{t("uiCourseCreate.underACompany")}</SelectItem>}
                </SelectContent>
              </Select>
              {providerType === "guild" && (
                <Select value={providerGuildId} onValueChange={setProviderGuildId}>
                  <SelectTrigger className="mt-2"><SelectValue placeholder={t("uiCourseCreate.selectGuild")} /></SelectTrigger>
                  <SelectContent>{adminGuilds.map((g) => <SelectItem key={g.id} value={g.id}>{g.name}</SelectItem>)}</SelectContent>
                </Select>
              )}
              {providerType === "company" && (
                <Select value={providerCompanyId} onValueChange={setProviderCompanyId}>
                  <SelectTrigger className="mt-2"><SelectValue placeholder={t("uiCourseCreate.selectCompany")} /></SelectTrigger>
                  <SelectContent>{adminCompanies.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
                </Select>
              )}
            </div>

            <Separator />

            <SearchableTagPicker
              label={t("uiCourseCreate.topicsHouses")}
              items={topics.map((topic) => ({ id: topic.id, name: topic.name }))}
              selectedIds={selectedTopics}
              onToggle={toggle(setSelectedTopics)}
              onSelectAll={() => setSelectedTopics(topics.map((topic) => topic.id))}
              onClearAll={() => setSelectedTopics([])}
              variant="checkboxes"
            />

            <SearchableTagPicker
              label={t("uiCourseCreate.territories")}
              items={territories.map((territory) => ({ id: territory.id, name: territory.name }))}
              selectedIds={selectedTerritories}
              onToggle={toggle(setSelectedTerritories)}
              onSelectAll={() => setSelectedTerritories(territories.map((territory) => territory.id))}
              onClearAll={() => setSelectedTerritories([])}
              variant="checkboxes"
            />

            <Button onClick={handleSave} disabled={!title.trim() || saving} className="w-full"><Save className="h-4 w-4 mr-2" /> {t("uiCourseCreate.saveCourse")}</Button>
          </div>

          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-lg font-semibold flex items-center gap-2"><BookOpen className="h-5 w-5" /> {t("uiCourseCreate.lessons")}{lessons.length})</h2>
              {isEdit && (
                <Button size="sm" onClick={() => openLessonDialog()}><Plus className="h-4 w-4 mr-1" /> {t("uiCourseCreate.addLesson")}</Button>
              )}
            </div>
            {!isEdit && <p className="text-sm text-muted-foreground">{t("uiCourseCreate.saveTheCourseFirstThenAdd")}</p>}
            {isEdit && lessons.length === 0 && <p className="text-sm text-muted-foreground">{t("uiCourseCreate.noLessonsYetClickAddLesson")}</p>}
            <div className="space-y-2">
              {lessons.map((lesson, i) => (
                <div key={lesson.id} className="flex items-center gap-2 rounded-lg border border-border bg-card p-3">
                  <div className="flex flex-col gap-0.5">
                    <button onClick={() => moveLesson(i, "up")} disabled={i === 0} aria-label={t("uiCourseCreate.moveUp")} className="text-muted-foreground hover:text-foreground disabled:opacity-30"><ChevronUp className="h-3.5 w-3.5" /></button>
                    <button onClick={() => moveLesson(i, "down")} disabled={i === lessons.length - 1} aria-label={t("uiCourseCreate.moveDown")} className="text-muted-foreground hover:text-foreground disabled:opacity-30"><ChevronDown className="h-3.5 w-3.5" /></button>
                  </div>
                  <span className="text-xs text-muted-foreground w-5">{i + 1}.</span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{lesson.title}</p>
                    <div className="flex gap-1.5 mt-0.5">
                      {lesson.is_preview && <Badge variant="outline" className="text-[10px]"><Eye className="h-2.5 w-2.5 mr-0.5" />{t("uiCourseCreate.preview")}</Badge>}
                      {lesson.video_url && <Badge variant="secondary" className="text-[10px]"><Video className="h-2.5 w-2.5 mr-0.5" />{t("uiCourseCreate.video")}</Badge>}
                    </div>
                  </div>
                  <Button size="sm" variant="ghost" onClick={() => openLessonDialog(lesson)} className="h-7 text-xs">{t("uiCourseCreate.edit")}</Button>
                  <Button size="sm" variant="ghost" onClick={() => deleteLesson(lesson)} aria-label={t("uiCourseCreate.deleteLesson")} className="h-7 text-xs text-destructive"><Trash2 className="h-3 w-3" /></Button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </motion.div>

      <Dialog open={lessonDialogOpen} onOpenChange={setLessonDialogOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto max-w-2xl">
          <DialogHeader><DialogTitle>{editingLesson ? t("uiCourseCreate.editLesson") : t("uiCourseCreate.addLesson2")}</DialogTitle></DialogHeader>
          <div className="space-y-4 mt-2">
            <div><label className="text-sm font-medium mb-1 block">{t("uiCourseCreate.title")}</label><Input value={lesTitle} onChange={(e) => setLesTitle(e.target.value)} maxLength={120} /></div>
            <div><label className="text-sm font-medium mb-1 block">{t("uiCourseCreate.contentMarkdown")}</label><Textarea value={lesContent} onChange={(e) => setLesContent(e.target.value)} className="resize-none min-h-[200px] font-mono text-sm" placeholder={t("uiCourseCreate.lessonContentPlaceholder")} /></div>
            <div><label className="text-sm font-medium mb-1 block">{t("uiCourseCreate.videoUrlOptional")}</label><Input value={lesVideoUrl} onChange={(e) => setLesVideoUrl(e.target.value)} placeholder="https://youtube.com/watch?v=..." /></div>
            <div className="flex items-center justify-between">
              <label className="text-sm font-medium">{t("uiCourseCreate.allowPreviewNonEnrolledUsersCan")}</label>
              <Switch checked={lesIsPreview} onCheckedChange={setLesIsPreview} />
            </div>
            <Button onClick={saveLesson} disabled={!lesTitle.trim()} className="w-full">{editingLesson ? t("uiCourseCreate.updateLesson") : t("uiCourseCreate.addLesson2")}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </PageShell>
  );
}
