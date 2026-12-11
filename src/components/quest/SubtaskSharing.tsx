import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { Clock, Hand, Loader2, Lock, ArrowDownToLine, Users } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { parseHours, taskActions } from "@/lib/questRegister";

const UNSET = "__unset__";

interface Props {
  questId: string;
  subtask: { id: string; visibility?: string | null; status?: string | null; assignee_user_ids?: string[] | null; external_source?: string | null };
  userId: string | null | undefined;
  canManage: boolean;
  questClosed?: boolean;
}

/**
 * Partage d'une tâche (décision de PA du 4/12) : interne (l'équipe) ou ouverte (toute personne qui voit la quête peut
 * la prendre), et déclaration d'heures par qui la porte. La base vérifie tout (take_quest_task, log_task_hours).
 */
export function SubtaskSharing({ questId, subtask, userId, canManage, questClosed }: Props) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const [hours, setHours] = useState("");
  const [note, setNote] = useState("");
  const [open, setOpen] = useState(false);
  const { canTake, canLogHours } = taskActions(subtask, userId, { questClosed });
  const synced = !!subtask.external_source;
  const refresh = () => qc.invalidateQueries({ queryKey: ["quest-subtasks", questId] });

  const setVisibility = async (v: string) => {
    setBusy("vis");
    const { error } = await supabase.from("quest_subtasks" as any).update({ visibility: v === UNSET ? null : v } as any).eq("id", subtask.id);
    setBusy(null);
    if (error) { toast.error(t("questTasks.failed"), { description: error.message }); return; }
    refresh();
  };

  const take = async () => {
    setBusy("take");
    const { error } = await (supabase as any).rpc("take_quest_task", { p_subtask_id: subtask.id });
    setBusy(null);
    if (error) { toast.error(t("questTasks.failed"), { description: error.message }); return; }
    toast.success(t("questTasks.taken"));
    refresh();
  };

  const logHours = async () => {
    const h = parseHours(hours);
    if (h === null) { toast.error(t("questTasks.hoursInvalid")); return; }
    setBusy("hours");
    const { error } = await (supabase as any).rpc("log_task_hours", { p_subtask_id: subtask.id, p_hours: h, p_note: note.trim() || null });
    setBusy(null);
    if (error) { toast.error(t("questTasks.failed"), { description: error.message }); return; }
    toast.success(t("questTasks.hoursLogged", { hours: h }));
    setHours(""); setNote(""); setOpen(false);
    qc.invalidateQueries({ queryKey: ["contribution-logs"] });
  };

  const badge = subtask.visibility === "ouverte"
    ? <Badge variant="outline" className="text-[10px] gap-1 border-primary/40 text-primary" title={t("questTasks.openHint")}><Users className="h-2.5 w-2.5" />{t("questTasks.open")}</Badge>
    : subtask.visibility === "interne"
      ? <Badge variant="outline" className="text-[10px] gap-1" title={t("questTasks.internalHint")}><Lock className="h-2.5 w-2.5" />{t("questTasks.internal")}</Badge>
      : null;

  return (
    <div className="flex items-center gap-1 shrink-0">
      {synced && <span title={t("questTasks.syncedHint")}><ArrowDownToLine className="h-3 w-3 text-muted-foreground" aria-label={t("questTasks.synced")} /></span>}
      {canManage ? (
        <Select value={subtask.visibility ?? UNSET} onValueChange={setVisibility} disabled={busy === "vis"}>
          <SelectTrigger className="h-7 w-[96px] text-[11px]" aria-label={t("questTasks.visibility")}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={UNSET} className="text-xs">{t("questTasks.unset")}</SelectItem>
            <SelectItem value="ouverte" className="text-xs">{t("questTasks.open")}</SelectItem>
            <SelectItem value="interne" className="text-xs">{t("questTasks.internal")}</SelectItem>
          </SelectContent>
        </Select>
      ) : badge}
      {canTake && (
        <Button size="sm" variant="outline" className="h-7 text-xs gap-1" disabled={busy === "take"} onClick={take}>
          {busy === "take" ? <Loader2 className="h-3 w-3 animate-spin" /> : <Hand className="h-3 w-3" />}{t("questTasks.take")}
        </Button>
      )}
      {canLogHours && (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button size="sm" variant="ghost" className="h-7 text-xs gap-1" title={t("questTasks.logHoursHint")}>
              <Clock className="h-3 w-3" />{t("questTasks.logHours")}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-64 space-y-2" align="end">
            <p className="text-xs text-muted-foreground">{t("questTasks.logHoursHint")}</p>
            <Input inputMode="decimal" value={hours} onChange={(e) => setHours(e.target.value)} placeholder={t("questTasks.hoursPlaceholder")} aria-label={t("questTasks.hours")} />
            <Input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder={t("questTasks.notePlaceholder")} aria-label={t("questTasks.note")} />
            <Button size="sm" className="w-full" disabled={busy === "hours" || !hours.trim()} onClick={logHours}>
              {busy === "hours" && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />}{t("questTasks.declare")}
            </Button>
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}
