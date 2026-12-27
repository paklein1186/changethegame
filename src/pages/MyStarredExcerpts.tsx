import i18n from "@/i18n/config";
import { useTranslation } from "react-i18next";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Star, BookOpen, ChevronDown, ChevronRight, ExternalLink,
  ThumbsUp, Flag, MoreHorizontal, Trash2, ArrowUpDown,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { formatDistanceToNow } from "date-fns";
import ReactMarkdown from "react-markdown";

const ENTITY_LABELS: Record<string, string> = { get GUILD() { return i18n.t("commonText.label.guild"); }, get QUEST() { return i18n.t("commonText.label.quest"); }, get COMPANY() { return i18n.t("commonText.label.company"); }, get TERRITORY() { return i18n.t("commonText.label.territory"); }, get COURSE() { return i18n.t("commonText.label.course"); }, get EVENT() { return i18n.t("commonText.label.event"); } };
const ENTITY_ROUTES: Record<string, string> = { GUILD: "/guilds", QUEST: "/quests", COMPANY: "/companies", COURSE: "/courses" };
const REPORT_REASONS = [
  { value: "INAPPROPRIATE", get label() { return i18n.t("uiMyStarredExcerpts.inappropriate"); } },
  { value: "HARASSMENT", get label() { return i18n.t("uiMyStarredExcerpts.harassment"); } },
  { value: "SPAM", get label() { return i18n.t("uiMyStarredExcerpts.spam"); } },
  { value: "IRRELEVANT", get label() { return i18n.t("uiMyStarredExcerpts.irrelevant"); } },
  { value: "OTHER", get label() { return i18n.t("uiMyStarredExcerpts.other"); } },
];

/** Extraits favoris de la personne, dans « Mon espace » › Favoris (lot 4 de l'audit du 11/12). */
export function StarredExcerptsList() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const navigate = useNavigate();

  const [filterSource, setFilterSource] = useState("all");
  const [filterEntity, setFilterEntity] = useState("all");
  const [searchTag, setSearchTag] = useState("");
  const [sortBy, setSortBy] = useState("newest");

  // Report dialog
  const [reportDialog, setReportDialog] = useState<{ open: boolean; excerptId: string } | null>(null);
  const [reportReason, setReportReason] = useState("INAPPROPRIATE");
  const [reportCustom, setReportCustom] = useState("");

  const { data: excerpts = [], isLoading } = useQuery({
    queryKey: ["my-starred-excerpts", user?.id],
    queryFn: async () => {
      if (!user?.id) return [];
      const { data } = await supabase
        .from("starred_excerpts")
        .select("*, unit_chat_threads!inner(entity_type, entity_id)")
        .eq("created_by_user_id", user.id)
        .eq("is_deleted", false)
        // Pods masqués (décision de PA du 2026-12-15) : les extraits de leurs discussions ne s'affichent plus.
        .neq("unit_chat_threads.entity_type", "POD")
        .order("created_at", { ascending: false });
      if (!data?.length) return [];

      const excerptIds = data.map(d => d.id);

      // Get user upvotes
      const { data: upvotes } = await supabase.from("starred_excerpt_upvotes").select("excerpt_id").eq("user_id", user.id).in("excerpt_id", excerptIds);
      const upvotedSet = new Set((upvotes ?? []).map(u => u.excerpt_id));

      const entityKeys = [...new Set(data.map((d: any) => `${d.unit_chat_threads.entity_type}:${d.unit_chat_threads.entity_id}`))];
      const nameMap: Record<string, string> = {};
      for (const key of entityKeys) {
        const [type, id] = key.split(":");
        try {
          if (type === "GUILD") { const { data: g } = await supabase.from("guilds").select("name").eq("id", id).single(); if (g) nameMap[key] = g.name; }
          else if (type === "QUEST") { const { data: q } = await supabase.from("quests").select("title").eq("id", id).single(); if (q) nameMap[key] = q.title; }
          else if (type === "COMPANY") { const { data: c } = await supabase.from("companies").select("name").eq("id", id).single(); if (c) nameMap[key] = c.name; }
          else if (type === "COURSE") { const { data: c } = await supabase.from("courses").select("title").eq("id", id).single(); if (c) nameMap[key] = c.title; }
        } catch { /* skip */ }
      }

      return data.map((d: any) => ({
        ...d,
        tags: Array.isArray(d.tags) ? d.tags : [],
        entityType: d.unit_chat_threads.entity_type,
        entityId: d.unit_chat_threads.entity_id,
        entityName: nameMap[`${d.unit_chat_threads.entity_type}:${d.unit_chat_threads.entity_id}`] || "Unknown",
        userUpvoted: upvotedSet.has(d.id),
      }));
    },
    enabled: !!user?.id,
  });

  // Filter
  let filtered = excerpts.filter((ex: any) => {
    if (filterSource === "agent" && !ex.is_from_agent) return false;
    if (filterSource === "human" && ex.is_from_agent) return false;
    if (filterEntity !== "all" && ex.entityType !== filterEntity) return false;
    if (searchTag.trim()) {
      const tags = (ex.tags as string[]).map(t => t.toLowerCase());
      if (!tags.some(t => t.includes(searchTag.toLowerCase()))) return false;
    }
    return true;
  });

  // Sort
  filtered = [...filtered].sort((a: any, b: any) => {
    if (sortBy === "upvoted") return (b.upvotes_count || 0) - (a.upvotes_count || 0);
    if (sortBy === "oldest") return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });

  // Group by entity
  const grouped: Record<string, any[]> = {};
  for (const ex of filtered) { const key = `${ex.entityType}:${ex.entityId}`; if (!grouped[key]) grouped[key] = []; grouped[key].push(ex); }

  const handleDelete = async (id: string) => {
    await supabase.from("starred_excerpts").update({ is_deleted: true, deleted_at: new Date().toISOString() }).eq("id", id);
    qc.invalidateQueries({ queryKey: ["my-starred-excerpts"] });
    toast({ title: t("uiMyStarredExcerpts.excerptRemoved") });
  };

  const handleToggleUpvote = async (excerptId: string, currentlyUpvoted: boolean) => {
    if (!user?.id) return;
    if (currentlyUpvoted) {
      await supabase.from("starred_excerpt_upvotes").delete().eq("excerpt_id", excerptId).eq("user_id", user.id);
    } else {
      await supabase.from("starred_excerpt_upvotes").insert({ excerpt_id: excerptId, user_id: user.id });
    }
    qc.invalidateQueries({ queryKey: ["my-starred-excerpts"] });
  };

  const handleReport = async () => {
    if (!reportDialog || !user?.id) return;
    try {
      await supabase.from("starred_excerpt_reports").insert({
        excerpt_id: reportDialog.excerptId, reported_by_user_id: user.id,
        reason: reportReason, custom_reason: reportCustom.trim() || null,
      });
      setReportDialog(null);
      toast({ title: t("uiMyStarredExcerpts.reportSubmittedThankYou") });
    } catch (e: any) {
      if (e.message?.includes("duplicate")) toast({ title: t("uiMyStarredExcerpts.alreadyReported"), variant: "destructive" });
      else toast({ title: t("uiMyStarredExcerpts.error"), description: e.message, variant: "destructive" });
    }
  };

  return (
    <>
      <div className="max-w-3xl mx-auto">
        <div className="flex items-center gap-3 mb-6">
          <Star className="h-6 w-6 text-accent" />
          <h2 className="font-display text-2xl font-bold">{t("uiMyStarredExcerpts.myStarredExcerpts")}</h2>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap gap-2 mb-4">
          <Select value={filterSource} onValueChange={setFilterSource}>
            <SelectTrigger className="w-32 text-xs h-8"><SelectValue placeholder={t("uiMyStarredExcerpts.source")} /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("uiMyStarredExcerpts.allSources")}</SelectItem>
              <SelectItem value="agent">{t("uiMyStarredExcerpts.aiOnly")}</SelectItem>
              <SelectItem value="human">{t("uiMyStarredExcerpts.humanOnly")}</SelectItem>
            </SelectContent>
          </Select>
          <Select value={filterEntity} onValueChange={setFilterEntity}>
            <SelectTrigger className="w-32 text-xs h-8"><SelectValue placeholder={t("uiMyStarredExcerpts.entity")} /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("uiMyStarredExcerpts.allUnits")}</SelectItem>
              {Object.entries(ENTITY_LABELS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={sortBy} onValueChange={setSortBy}>
            <SelectTrigger className="w-32 text-xs h-8"><ArrowUpDown className="h-3 w-3 mr-1" /><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="newest">{t("uiMyStarredExcerpts.newest")}</SelectItem>
              <SelectItem value="oldest">{t("uiMyStarredExcerpts.oldest")}</SelectItem>
              <SelectItem value="upvoted">{t("uiMyStarredExcerpts.mostUpvoted")}</SelectItem>
            </SelectContent>
          </Select>
          <Input placeholder={t("uiMyStarredExcerpts.filterByTag")} value={searchTag} onChange={(e) => setSearchTag(e.target.value)} className="w-36 text-xs h-8" />
        </div>

        {isLoading && <p className="text-sm text-muted-foreground">{t("uiMyStarredExcerpts.loading")}</p>}

        {!isLoading && filtered.length === 0 && (
          <div className="flex flex-col items-center justify-center py-16 text-center text-muted-foreground gap-2">
            <BookOpen className="h-10 w-10 opacity-30" />
            <p className="text-sm">{t("uiMyStarredExcerpts.youHavenTStarredAnyExcerpts")}</p>
            <p className="text-xs">{t("uiMyStarredExcerpts.useTheIconInChatsTo")}</p>
          </div>
        )}

        {Object.entries(grouped).map(([key, items]) => {
          const first = items[0];
          const entityLabel = ENTITY_LABELS[first.entityType] || first.entityType;
          const route = ENTITY_ROUTES[first.entityType];
          return (
            <div key={key} className="mb-6">
              <div className="flex items-center gap-2 mb-2">
                <Badge variant="outline" className="text-[11px]">{entityLabel}</Badge>
                <span className="text-sm font-semibold">{first.entityName}</span>
                {route && (
                  <Button variant="ghost" size="sm" className="text-xs h-6 px-2" onClick={() => navigate(`${route}/${first.entityId}`)}>
                    <ExternalLink className="h-3 w-3 mr-1" /> {t("uiMyStarredExcerpts.open")}
                  </Button>
                )}
              </div>
              <div className="space-y-2 pl-2 border-l-2 border-border">
                {items.map((ex: any) => (
                  <PersonalExcerptItem key={ex.id} excerpt={ex}
                    onDelete={() => handleDelete(ex.id)}
                    onUpvote={() => handleToggleUpvote(ex.id, ex.userUpvoted)}
                    onReport={() => { setReportDialog({ open: true, excerptId: ex.id }); setReportReason("INAPPROPRIATE"); setReportCustom(""); }}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {/* Report Dialog */}
      {reportDialog && (
        <Dialog open={reportDialog.open} onOpenChange={(open) => !open && setReportDialog(null)}>
          <DialogContent className="sm:max-w-sm">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2"><Flag className="h-4 w-4 text-destructive" /> {t("uiMyStarredExcerpts.reportExcerpt")}</DialogTitle>
              <DialogDescription>{t("uiMyStarredExcerpts.whyAreYouReportingThisExcerpt")}</DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <Select value={reportReason} onValueChange={setReportReason}>
                <SelectTrigger className="text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>{REPORT_REASONS.map(r => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}</SelectContent>
              </Select>
              {reportReason === "OTHER" && <Textarea value={reportCustom} onChange={(e) => setReportCustom(e.target.value)} placeholder={t("uiMyStarredExcerpts.pleaseDescribe")} rows={3} className="text-sm" />}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setReportDialog(null)}>{t("uiMyStarredExcerpts.cancel")}</Button>
              <Button variant="destructive" onClick={handleReport}><Flag className="h-3.5 w-3.5 mr-1" /> {t("uiMyStarredExcerpts.submit")}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

function PersonalExcerptItem({ excerpt, onDelete, onUpvote, onReport }: { excerpt: any; onDelete: () => void; onUpvote: () => void; onReport: () => void }) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const displayTitle = excerpt.title || excerpt.excerpt_text.slice(0, 60) + (excerpt.excerpt_text.length > 60 ? "…" : "");

  return (
    <div className="rounded-lg border border-border p-3 bg-card space-y-1.5">
      <div className="flex items-start justify-between gap-2">
        <button onClick={() => setExpanded(!expanded)} className="flex items-center gap-1.5 text-left flex-1 min-w-0">
          {expanded ? <ChevronDown className="h-3 w-3 shrink-0" /> : <ChevronRight className="h-3 w-3 shrink-0" />}
          <span className="text-sm font-medium truncate">{displayTitle}</span>
        </button>
        <div className="flex items-center gap-1.5 shrink-0">
          <button onClick={onUpvote} className={`flex items-center gap-0.5 text-xs transition-colors ${excerpt.userUpvoted ? "text-primary font-semibold" : "text-muted-foreground hover:text-primary"}`}>
            <ThumbsUp className="h-3 w-3" />
            {(excerpt.upvotes_count || 0) > 0 && <span>{excerpt.upvotes_count}</span>}
          </button>
          <Badge variant="outline" className="text-[11px]">{excerpt.is_from_agent ? t("uiMyStarredExcerpts.agent") : t("uiMyStarredExcerpts.human")}</Badge>
          <span className="text-[11px] text-muted-foreground">{formatDistanceToNow(new Date(excerpt.created_at), { addSuffix: true })}</span>
          <DropdownMenu>
            <DropdownMenuTrigger asChild><button type="button" aria-label={t("iconLabels.moreActions")} className="inline-flex h-9 w-9 sm:h-7 sm:w-7 items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><MoreHorizontal className="h-3.5 w-3.5" /></button></DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="text-xs">
              <DropdownMenuItem onClick={onReport} className="text-xs gap-2"><Flag className="h-3 w-3" /> {t("uiMyStarredExcerpts.report")}</DropdownMenuItem>
              <DropdownMenuItem onClick={onDelete} className="text-xs text-destructive gap-2"><Trash2 className="h-3 w-3" /> {t("uiMyStarredExcerpts.delete")}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {(excerpt.tags as string[]).length > 0 && (
        <div className="flex flex-wrap gap-1 pl-5">
          {(excerpt.tags as string[]).map((tag: string, i: number) => <Badge key={i} variant="secondary" className="text-[11px]">{tag}</Badge>)}
        </div>
      )}

      {expanded && (
        <div className="pl-5 space-y-2">
          <div className="prose prose-sm max-w-none dark:prose-invert text-sm bg-muted/30 rounded-lg p-2"><ReactMarkdown>{excerpt.excerpt_text}</ReactMarkdown></div>
        </div>
      )}
    </div>
  );
}
