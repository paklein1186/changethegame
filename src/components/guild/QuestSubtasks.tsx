import { useState, useRef, useCallback, useEffect } from "react";
import { toneClass } from "@/lib/statusTone";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { notifyContributionLogged } from "@/lib/economyNotifications";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useToast } from "@/hooks/use-toast";
import { useXpCredits } from "@/hooks/useXpCredits";
import { useUnpaidCreditsNotice } from "@/hooks/useQuestCompletionRewards";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Plus, GripVertical, Trash2, CalendarDays, Undo2, Eye, EyeOff, Lock } from "lucide-react";
import { CurrencyIcon } from "@/components/CurrencyIcon";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { PriorityPicker, type Priority } from "@/components/PriorityPicker";
import { AIWriterButton } from "@/components/AIWriterButton";
import { unconfirmedStatus, withLocalStatus } from "@/lib/subtaskStatus";
import { SubtaskSharing } from "@/components/quest/SubtaskSharing";
import { isSubtaskBlocked } from "@/lib/questClosing";
import { useViewAs } from "@/components/viewAs/ViewAsContext";
import { contributorCanReadTask } from "@/lib/viewAs";
import { useQuestSubtaskNeedLinks } from "@/hooks/useQuestSubtaskNeedLinks";
import { subtaskPaidInCredits } from "@/lib/subtaskCompletion";
import { Link } from "react-router-dom";

interface QuestSubtasksProps {
  questId: string;
  questOwnerId: string;
  guildId?: string | null;
  canManage: boolean;
  questCoinBudget?: number;
  valuePieCalculated?: boolean;
  coinBudget?: number;
  /** Quête close : tout se fige ; les sous-tâches pas faites se lisent « bloquées ». */
  questClosed?: boolean;
}

const STATUS_OPTIONS = ["BACKLOG", "TODO", "IN_PROGRESS", "DONE"] as const;
const STATUS_COLORS: Record<string, string> = {
  BACKLOG: toneClass("BACKLOG"),
  TODO: toneClass("TODO"),
  IN_PROGRESS: toneClass("IN_PROGRESS"),
  DONE: toneClass("DONE"),
};

export function QuestSubtasks({ questId, questOwnerId, guildId, canManage: canManageQuest, questCoinBudget = 0, valuePieCalculated = false, coinBudget = 0, questClosed = false }: QuestSubtasksProps) {
  const canManage = canManageQuest && !questClosed;
  const { t } = useTranslation();
  const currentUser = useCurrentUser();
  const { toast } = useToast();
  const { i18n } = useTranslation();
  const lang = i18n.language;
  const { claimReward } = useXpCredits();
  const noticeUnpaid = useUnpaidCreditsNotice();
  const qc = useQueryClient();
  const [newTitle, setNewTitle] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [showDescField, setShowDescField] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
  const [showDone, setShowDone] = useState(false);
  const [pendingDone, setPendingDone] = useState<Map<string, string>>(new Map()); // id -> prevStatus
  const pendingTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  // Statuts écrits ici que la base n'a pas encore renvoyés (voir lib/subtaskStatus).
  const [localStatus, setLocalStatus] = useState<Map<string, string>>(new Map());
  // Tâches nées d'une réponse acceptée à un besoin (PA, 28/12).
  const { data: needLinks = new Map() } = useQuestSubtaskNeedLinks(questId);
  const needLinksRef = useRef(needLinks);
  needLinksRef.current = needLinks;
  const { data: serverSubtasks = [], isLoading } = useQuery({
    queryKey: ["quest-subtasks", questId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("quest_subtasks" as any)
        .select("*, priority, contribution_weight")
        .eq("quest_id", questId)
        .order("order_index");
      if (error) throw error;
      // Fetch assignee profiles from assignee_user_ids array
      const allUserIds = (data || []).flatMap((s: any) => s.assignee_user_ids || (s.assignee_user_id ? [s.assignee_user_id] : []));
      const uniqueUserIds = [...new Set(allUserIds)].filter(Boolean);
      let profileMap = new Map();
      if (uniqueUserIds.length > 0) {
        const { data: profiles } = await supabase.from("profiles_public").select("user_id, name, avatar_url").in("user_id", uniqueUserIds);
        profileMap = new Map((profiles || []).map(p => [p.user_id, p]));
      }
      return (data || []).map((s: any) => {
        const ids: string[] = s.assignee_user_ids?.length > 0 ? s.assignee_user_ids : (s.assignee_user_id ? [s.assignee_user_id] : []);
        return { ...s, assignee_user_ids: ids, assignees: ids.map((id: string) => profileMap.get(id)).filter(Boolean) };
      });
    },
  });

  // Vue Membre (« Voir en tant que ») : un contributeur ne lit pas les tâches internes à l'équipe (can_read_quest_task).
  const { mode: previewMode } = useViewAs();
  const readableSubtasks = previewMode === "membre"
    ? (serverSubtasks as any[]).filter((s: any) => contributorCanReadTask(s.visibility))
    : (serverSubtasks as any[]);
  const subtasks = withLocalStatus(readableSubtasks, localStatus);
  useEffect(() => {
    setLocalStatus((prev) => {
      if (prev.size === 0) return prev;
      const next = unconfirmedStatus(serverSubtasks as any[], prev);
      return next.size === prev.size ? prev : next;
    });
  }, [serverSubtasks]);

  // Batch-fetch subtask title translations for current language
  const subtaskIds = subtasks.map((s: any) => s.id);
  const { data: subtaskTranslations = [] } = useQuery({
    queryKey: ["subtask-translations", questId, lang, subtaskIds.join(",")],
    queryFn: async () => {
      if (subtaskIds.length === 0) return [];
      const { data } = await supabase
        .from("content_translations")
        .select("entity_id, translated_text")
        .eq("entity_type", "QUEST_SUBTASK")
        .eq("field_name", "title")
        .eq("language_code", lang)
        .in("entity_id", subtaskIds);
      return data ?? [];
    },
    enabled: lang !== "en" && subtaskIds.length > 0,
    staleTime: 5 * 60_000,
  });
  const subtaskTrMap = new Map(subtaskTranslations.map((t: any) => [t.entity_id, t.translated_text]));

  // Fetch assignable people: quest creator + approved participants + parent entity members (guild/company)
  const { data: guildMembers = [] } = useQuery({
    queryKey: ["quest-assignable-people", questId],
    queryFn: async () => {
      const { data: parts } = await supabase
        .from("quest_participants")
        .select("user_id")
        .eq("quest_id", questId)
        .eq("status", "APPROVED");
      const { data: quest } = await supabase
        .from("quests")
        .select("created_by_user_id, owner_type, owner_id, guild_id, company_id")
        .eq("id", questId)
        .single();
      const ids = new Set<string>();
      (parts || []).forEach((p: any) => p.user_id && ids.add(p.user_id));
      if ((quest as any)?.created_by_user_id) ids.add((quest as any).created_by_user_id);

      // Resolve parent entity members
      const guildId = (quest as any)?.guild_id || ((quest as any)?.owner_type === "GUILD" ? (quest as any)?.owner_id : null);
      const companyId = (quest as any)?.company_id || ((quest as any)?.owner_type === "COMPANY" ? (quest as any)?.owner_id : null);
      if (guildId) {
        const { data: gm } = await supabase.from("guild_members").select("user_id").eq("guild_id", guildId);
        (gm || []).forEach((m: any) => m.user_id && ids.add(m.user_id));
      }
      if (companyId) {
        const { data: cm } = await supabase.from("company_members").select("user_id").eq("company_id", companyId);
        (cm || []).forEach((m: any) => m.user_id && ids.add(m.user_id));
      }
      const list = Array.from(ids);
      if (list.length === 0) return [];
      const { data: profiles } = await supabase
        .from("profiles_public")
        .select("user_id, name, avatar_url")
        .in("user_id", list);
      return profiles || [];
    },
    enabled: !!questId,
  });

  const addSubtask = async () => {
    if (!newTitle.trim()) return;
    setAdding(true);
    const { error } = await supabase.from("quest_subtasks" as any).insert({
      quest_id: questId,
      title: newTitle.trim(),
      description: newDescription.trim() || null,
      order_index: subtasks.length,
      assignee_user_id: currentUser.id || null,
      assignee_user_ids: currentUser.id ? [currentUser.id] : [],
    } as any);
    if (error) { toast({ title: t("uiQuestSubtasks.failedToAddSubtask"), variant: "destructive" }); }
    else { setNewTitle(""); setNewDescription(""); setShowDescField(false); qc.invalidateQueries({ queryKey: ["quest-subtasks", questId] }); }
    setAdding(false);
  };

  const updateStatus = async (subtaskId: string, status: string) => {
    setLocalStatus((prev) => new Map(prev).set(subtaskId, status));
    // Une relecture en cours date d'avant cette écriture : elle ramènerait l'ancien statut.
    await qc.cancelQueries({ queryKey: ["quest-subtasks", questId] });
    const { error } = await supabase.from("quest_subtasks" as any).update({ status } as any).eq("id", subtaskId);
    if (error) {
      setLocalStatus((prev) => { const next = new Map(prev); next.delete(subtaskId); return next; });
      toast({ title: t("uiQuestSubtasks.statusNotSaved"), description: error.message, variant: "destructive" });
    }
    qc.invalidateQueries({ queryKey: ["quest-subtasks", questId] });
    return !error;
  };

  const commitSubtaskDone = useCallback(async (subtaskId: string) => {
    setPendingDone((prev) => { const next = new Map(prev); next.delete(subtaskId); return next; });
    pendingTimers.current.delete(subtaskId);

    // Persist to DB (the status shows DONE at once, and stays so until the database confirms it)
    if (!(await updateStatus(subtaskId, "DONE"))) return;

    // Tâche née d'une réponse à un besoin : la réponse est « réalisée » si c'est une de ses parties qui coche
    // (la base le vérifie ; un responsable qui coche ne la marque pas à la place des personnes engagées).
    const need = needLinksRef.current.get(subtaskId);
    if (need) void (supabase as any).rpc("mark_need_contribution_delivered", { p_proposal_id: need.proposal_id });

    // XP et crédits des porteurs : la base relit la tâche faite, fixe les montants, prend les crédits sur le séquestre
    // de la quête et ne paie qu'une fois ; ce que le séquestre ne couvre pas est signalé.
    claimReward("subtask_completed", subtaskId, false).then((claim) => noticeUnpaid([claim]));

    // Log contributions for all assignees
    const subtask = subtasks.find((s: any) => s.id === subtaskId);
    const assigneeIds: string[] = subtask?.assignee_user_ids?.length > 0
      ? subtask.assignee_user_ids
      : (subtask?.assignee_user_id ? [subtask.assignee_user_id] : [currentUser.id].filter(Boolean));

    // Une tâche née d'une réponse payée en crédits n'est pas une contribution (PA, 2026-12-29).
    const paidInCredits = assigneeIds.length > 0 && await subtaskPaidInCredits(supabase, subtaskId);
    for (const assigneeId of paidInCredits ? [] : assigneeIds) {
      // Auto-insert contribution log with deduplication
      (async () => {
        try {
          const logTitle = "✓ " + (subtask?.title || "");
          const weightFactor = subtask?.contribution_weight > 0 ? Number(subtask.contribution_weight) : 1.0;
          const halfDays = 1;
          const baseUnits = halfDays;
          const weightedUnits = baseUnits * weightFactor;

          const { data: existing } = await supabase
            .from("contribution_logs" as any)
            .select("id")
            .eq("quest_id", questId)
            .eq("user_id", assigneeId)
            .eq("subtask_id", subtaskId)
            .limit(1);

          if (!existing || existing.length === 0) {
            const { data: log } = await supabase.from("contribution_logs" as any).insert({
              user_id: assigneeId,
              quest_id: questId,
              guild_id: guildId || null,
              subtask_id: subtaskId,
              contribution_type: "TIME",
              title: logTitle,
              task_type: "general",
              half_days: halfDays,
              base_units: baseUnits,
              weight_factor: weightFactor,
              weighted_units: weightedUnits,
              ip_licence: "CC-BY-SA",
            } as any).select("id").maybeSingle();
            qc.invalidateQueries({ queryKey: ["contribution-logs", questId] });

            // La base vérifie qu'un responsable annonce une contribution réellement enregistrée.
            if (assigneeId !== currentUser.id && (log as any)?.id) notifyContributionLogged((log as any).id);
          }

          // Le journal : la base inscrit la sous-tâche terminée (déclencheur de quest_subtasks) ; les $CTG réellement
          // émis sont dans le portefeuille, pas un montant prévu écrit au nom du porteur.
        } catch (e) {
          console.error("Failed to log contribution from subtask", e);
        }
      })();
    }

    // Invalidate contribution logs
    qc.invalidateQueries({ queryKey: ["contribution-logs"] });

    // Toutes les sous-tâches faites : le Value Pie peut être calculé (plus de notification depuis le navigateur).
    const allOtherDone = subtasks.every((s: any) => s.id === subtaskId || s.status === "DONE");
    if (allOtherDone && subtasks.length > 0 && questCoinBudget > 0 && !valuePieCalculated) {
      toast({ title: t("uiQuestSubtasks.allTasksCompleteTheValuePie") });
    }
  }, [questId, subtasks, currentUser.id, claimReward, noticeUnpaid, qc, questOwnerId, questCoinBudget, valuePieCalculated, toast]);

  // Le minuteur appelle toujours la version à jour : celle du clic ne voyait pas les tâches cochées entre-temps.
  const commitRef = useRef(commitSubtaskDone);
  commitRef.current = commitSubtaskDone;

  const undoSubtaskDone = useCallback((subtaskId: string) => {
    const timer = pendingTimers.current.get(subtaskId);
    if (timer) clearTimeout(timer);
    pendingTimers.current.delete(subtaskId);
    setPendingDone((prev) => { const next = new Map(prev); next.delete(subtaskId); return next; });
  }, []);

  const handleSubtaskStatusChange = (subtaskId: string, newStatus: string, currentStatus: string) => {
    // Cancel any pending done
    if (pendingDone.has(subtaskId)) {
      const timer = pendingTimers.current.get(subtaskId);
      if (timer) clearTimeout(timer);
      pendingTimers.current.delete(subtaskId);
      setPendingDone((prev) => { const next = new Map(prev); next.delete(subtaskId); return next; });
    }

    if (newStatus === "DONE") {
      setPendingDone((prev) => new Map(prev).set(subtaskId, currentStatus));
      const timer = setTimeout(() => commitRef.current(subtaskId), 5000);
      pendingTimers.current.set(subtaskId, timer);
      return;
    }

    updateStatus(subtaskId, newStatus);
  };

  const toggleAssignee = async (subtaskId: string, userId: string) => {
    const subtask = subtasks.find((s: any) => s.id === subtaskId);
    const current: string[] = subtask?.assignee_user_ids || [];
    const updated = current.includes(userId) ? current.filter((id: string) => id !== userId) : [...current, userId];
    await supabase.from("quest_subtasks" as any).update({
      assignee_user_ids: updated,
      assignee_user_id: updated[0] || null, // keep legacy column in sync
    } as any).eq("id", subtaskId);
    qc.invalidateQueries({ queryKey: ["quest-subtasks", questId] });
  };

  const updateSubtaskPriority = async (subtaskId: string, priority: Priority) => {
    await supabase.from("quest_subtasks" as any).update({ priority } as any).eq("id", subtaskId);
    qc.invalidateQueries({ queryKey: ["quest-subtasks", questId] });
  };

  const updateSubtaskCredits = async (subtaskId: string, credits: number) => {
    await supabase.from("quest_subtasks" as any).update({ credit_reward: credits } as any).eq("id", subtaskId);
    qc.invalidateQueries({ queryKey: ["quest-subtasks", questId] });
  };

  const updateSubtaskWeight = async (subtaskId: string, weight: number) => {
    await supabase.from("quest_subtasks" as any).update({ contribution_weight: weight } as any).eq("id", subtaskId);
    qc.invalidateQueries({ queryKey: ["quest-subtasks", questId] });
  };

  const deleteSubtask = async (subtaskId: string) => {
    await supabase.from("quest_subtasks" as any).delete().eq("id", subtaskId);
    qc.invalidateQueries({ queryKey: ["quest-subtasks", questId] });
  };

  const updateSubtaskTitle = async (subtaskId: string, title: string) => {
    if (!title.trim()) return;
    await supabase.from("quest_subtasks" as any).update({ title: title.trim() } as any).eq("id", subtaskId);
    qc.invalidateQueries({ queryKey: ["quest-subtasks", questId] });
    setEditingId(null);
  };

  const startEditing = (subtask: any) => {
    setEditingId(subtask.id);
    setEditingTitle(subtask.title);
  };

  const doneCount = subtasks.filter((s: any) => s.status === "DONE").length;
  const totalCount = subtasks.length;

  const canEditSubtask = (subtask: any) =>
    !questClosed && (canManage || (subtask.assignee_user_ids || []).includes(currentUser.id));

  if (isLoading) return <p className="text-sm text-muted-foreground">{t("uiQuestSubtasks.loadingSubtasks")}</p>;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="font-display font-semibold text-sm flex items-center gap-2">
          {t("uiQuestSubtasks.subtasks")}
          {totalCount > 0 && (
            <Badge variant="secondary" className="text-xs">{doneCount}/{totalCount} done</Badge>
          )}
        </h3>
      </div>

      <div className="space-y-1.5">
        {subtasks
          .filter((subtask: any) => {
            if (showDone) return true;
            // Always show pending-done tasks (undo window)
            if (pendingDone.has(subtask.id)) return true;
            return subtask.status !== "DONE";
          })
          .map((subtask: any) => {
          const isPending = pendingDone.has(subtask.id);

          if (isPending) {
            return (
              <div key={subtask.id} className="flex items-center gap-2 rounded-md border border-border bg-success/5 p-2">
                <div className="flex-1">
                  <span className="text-sm text-muted-foreground line-through">{subtaskTrMap.get(subtask.id) || subtask.title}</span>
                  <span className="block text-[11px] text-warning-foreground">{t("uiQuestSubtasks.contributionAutomaticallyLogged")}</span>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 gap-1.5 text-xs"
                  onClick={() => undoSubtaskDone(subtask.id)}
                >
                  <Undo2 className="h-3 w-3" /> {t("uiQuestSubtasks.undo")}
                </Button>
              </div>
            );
          }

          return (
          <div key={subtask.id} className="flex items-center gap-2 rounded-md border border-border bg-card p-2 group">
            <PriorityPicker
              value={subtask.priority || "NONE"}
              onChange={(p) => updateSubtaskPriority(subtask.id, p)}
              disabled={!canEditSubtask(subtask)}
            />
            <Checkbox
              checked={subtask.status === "DONE"}
              disabled={!canEditSubtask(subtask)}
              onCheckedChange={(checked) => handleSubtaskStatusChange(subtask.id, checked ? "DONE" : "TODO", subtask.status)}
            />
            {editingId === subtask.id && canEditSubtask(subtask) ? (
              <Input
                value={editingTitle}
                onChange={(e) => setEditingTitle(e.target.value)}
                onBlur={() => updateSubtaskTitle(subtask.id, editingTitle)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") updateSubtaskTitle(subtask.id, editingTitle);
                  if (e.key === "Escape") setEditingId(null);
                }}
                autoFocus
                className="flex-1 h-7 text-sm"
              />
            ) : (
              <span
                className={`flex-1 text-sm cursor-pointer ${subtask.status === "DONE" ? "line-through text-muted-foreground" : ""}`}
                onDoubleClick={() => canEditSubtask(subtask) && startEditing(subtask)}
              >
                {subtaskTrMap.get(subtask.id) || subtask.title}
              </span>
            )}
            {needLinks.get(subtask.id) && (
              <Link to={`/quests/${questId}?tab=explore#need-${needLinks.get(subtask.id)!.need_id}`} className="shrink-0"
                title={t("needTasks.fromNeed", { need: needLinks.get(subtask.id)!.need_title ?? "" })}>
                <Badge variant="outline" className="text-[11px] hover:border-primary/50">{t("needTasks.needBadge")}</Badge>
              </Link>
            )}
            {isSubtaskBlocked(subtask, questClosed) && (
              <Badge variant="outline" className="text-[11px] gap-1 shrink-0" title={t("questClosing.blockedHint")}>
                <Lock className="h-2.5 w-2.5" />{t("questClosing.blocked")}
              </Badge>
            )}
            <SubtaskSharing questId={questId} subtask={subtask} userId={currentUser.id} canManage={canManage} questClosed={questClosed} />
            {canEditSubtask(subtask) && (
              <Select value={subtask.status} onValueChange={(v) => handleSubtaskStatusChange(subtask.id, v, subtask.status)}>
                <SelectTrigger className="w-[110px] h-7 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STATUS_OPTIONS.map(s => (
                    <SelectItem key={s} value={s} className="text-xs">{s.replace(/_/g, " ")}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            {/* Assignee avatar stack + add picker */}
            <div className="flex items-center -space-x-1">
              {(subtask.assignees || []).map((a: any) => (
                <Avatar key={a.user_id} className="h-6 w-6 border-2 border-background">
                  <AvatarImage src={a.avatar_url} />
                  <AvatarFallback className="text-[11px]">{a.name?.[0]}</AvatarFallback>
                </Avatar>
              ))}
              {canManage && guildMembers.length > 0 && (
                <Popover>
                  <PopoverTrigger asChild>
                    <button className="h-6 w-6 rounded-full border-2 border-dashed border-muted-foreground/30 flex items-center justify-center hover:border-primary hover:bg-primary/10 transition-colors ml-1">
                      <Plus className="h-3 w-3 text-muted-foreground" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent className="w-48 p-2" align="end">
                    <p className="text-xs font-medium text-muted-foreground mb-2">{t("uiQuestSubtasks.assignMembers")}</p>
                    <div className="space-y-1 max-h-48 overflow-y-auto">
                      {guildMembers.map((m: any) => {
                        const isAssigned = (subtask.assignee_user_ids || []).includes(m.user_id);
                        return (
                          <button
                            key={m.user_id}
                            onClick={() => toggleAssignee(subtask.id, m.user_id)}
                            className={`w-full flex items-center gap-2 rounded-md px-2 py-1.5 text-xs transition-colors ${isAssigned ? "bg-primary/10 text-primary" : "hover:bg-muted"}`}
                          >
                            <Avatar className="h-5 w-5">
                              <AvatarImage src={m.avatar_url} />
                              <AvatarFallback className="text-[11px]">{m.name?.[0]}</AvatarFallback>
                            </Avatar>
                            <span className="truncate">{m.name}</span>
                            {isAssigned && <span className="ml-auto text-primary">✓</span>}
                          </button>
                        );
                      })}
                    </div>
                  </PopoverContent>
                </Popover>
              )}
            </div>
            {/* Credit reward indicator */}
            {canManage ? (
              <div className="flex items-center gap-0.5" title={t("uiQuestSubtasks.coinsFiatBackedRewardForCompleting")}>
                <CurrencyIcon currency="coins" className="h-3 w-3" />
                <Input
                  type="number"
                  min="0"
                  value={subtask.credit_reward ?? 0}
                  onChange={(e) => updateSubtaskCredits(subtask.id, parseInt(e.target.value) || 0)}
                  className="w-14 h-6 text-[11px] text-center p-0"
                  title={t("uiQuestSubtasks.coinsFiatBackedRewardForCompleting")}
                />
              </div>
            ) : (subtask.credit_reward ?? 0) > 0 ? (
              <Badge variant="outline" className="text-[11px] gap-0.5 text-warning-foreground">
                <CurrencyIcon currency="coins" className="h-2.5 w-2.5" />{subtask.credit_reward} Cr
              </Badge>
            ) : null}
            {/* $CTG reward input */}
            {canManage ? (
              <div className="flex items-center gap-0.5" title={t("uiQuestSubtasks.ctgContributionTokenRewardOnCompletion")}>
                <CurrencyIcon currency="ctg" className="h-3 w-3" />
                <Input
                  type="number"
                  min={0}
                  step={0.5}
                  value={subtask.ctg_reward ?? 1.0}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value) || 1.0;
                    supabase.from("quest_subtasks" as any).update({ ctg_reward: v } as any).eq("id", subtask.id)
                      .then(() => qc.invalidateQueries({ queryKey: ["quest-subtasks", questId] }));
                  }}
                  className="w-14 h-6 text-[11px] text-center p-0"
                  title={t("uiQuestSubtasks.ctgContributionTokenRewardOnCompletion")}
                />
              </div>
            ) : (
              <span className="text-[11px] text-success-foreground font-medium whitespace-nowrap">
                🌱 {subtask.ctg_reward ?? 1.0} $CTG
              </span>
            )}
            {/* $CTG weight input */}
            {canManage && (
              <div className="flex items-center gap-0.5" title={t("uiQuestSubtasks.contributionWeightMultiplierInTheValue")}>
                <CurrencyIcon currency="weight" className="h-3 w-3" />
                <Input
                  type="number"
                  min={0.5}
                  max={5.0}
                  step={0.5}
                  value={subtask.contribution_weight ?? 1.0}
                  onChange={(e) => updateSubtaskWeight(subtask.id, parseFloat(e.target.value) || 1.0)}
                  className="w-14 h-6 text-[11px] text-center p-0"
                  title={t("uiQuestSubtasks.contributionWeightMultiplierInTheValue")}
                />
              </div>
            )}
            {/* Estimated WU badge for assignee */}
            {coinBudget > 0 && (subtask.assignee_user_ids || []).includes(currentUser.id) && (() => {
              const estWu = (subtask.credit_reward || 1) * (subtask.contribution_weight || 1.0);
              return (
                <span className="text-[11px] text-success-foreground font-medium whitespace-nowrap">
                  {estWu.toFixed(1)} wu estimés
                </span>
              );
            })()}
            {canManage && (
              <Button variant="ghost" size="icon" className="h-7 w-7 opacity-0 group-hover:opacity-100" onClick={() => deleteSubtask(subtask.id)}>
                <Trash2 className="h-3.5 w-3.5 text-destructive" />
              </Button>
            )}
          </div>
          );
        })}
      </div>

      {/* Show/hide completed tasks */}
      {doneCount > 0 && (
        <Button
          variant="ghost"
          size="sm"
          className="h-7 text-xs gap-1.5 text-muted-foreground"
          onClick={() => setShowDone(!showDone)}
        >
          {showDone ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
          {showDone ? t("uiQuestSubtasks.hideCompletedTasks") : `View completed tasks (${doneCount})`}
        </Button>
      )}

      {canManage && (
        <div className="space-y-2">
          <div className="flex gap-2">
            <Input
              placeholder={t("uiQuestSubtasks.addASubtask")}
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && !showDescField && addSubtask()}
              className="h-8 text-sm"
            />
            <Button size="sm" onClick={addSubtask} disabled={!newTitle.trim() || adding} className="h-8">
              <Plus className="h-3.5 w-3.5 mr-1" /> {t("uiQuestSubtasks.add")}
            </Button>
          </div>
          <div className="flex items-center gap-2">
            <AIWriterButton
              type="rewrite_title"
              context={{ entityType: "subtask" }}
              currentText={newTitle}
              onAccept={(text) => setNewTitle(text)}
              label={t("uiQuestSubtasks.aiTitle")}
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 text-xs"
              onClick={() => setShowDescField(!showDescField)}
            >
              {showDescField ? t("uiQuestSubtasks.hideDescription") : t("uiQuestSubtasks.description")}
            </Button>
          </div>
          {showDescField && (
            <div>
              <Textarea
                placeholder={t("uiQuestSubtasks.subtaskDescriptionOptional")}
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                className="text-sm"
                rows={2}
              />
              <AIWriterButton
                type="rewrite_description"
                context={{ entityType: "subtask", title: newTitle }}
                currentText={newDescription}
                onAccept={(text) => setNewDescription(text)}
                label={t("uiQuestSubtasks.aiDescription")}
                className="mt-1"
              />
            </div>
          )}
        </div>
      )}

      {totalCount > 0 && doneCount === totalCount && (
        <p className="text-xs text-success-foreground font-medium">{t("uiQuestSubtasks.allSubtasksCompletedConsiderMarkingThis")}</p>
      )}
    </div>
  );
}
