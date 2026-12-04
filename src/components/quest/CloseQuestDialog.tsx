import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useXpCredits } from "@/hooks/useXpCredits";
import { useQuestCompletionRewards } from "@/hooks/useQuestCompletionRewards";
import { XP_EVENT_TYPES, CREDIT_TX_TYPES } from "@/lib/xpCreditsConfig";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { closingSummary, type RemainingChoice } from "@/lib/questClosing";

interface Props {
  quest: { id: string; title: string; created_by_user_id: string; credit_reward?: number | null; credit_budget?: number | null };
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onClosed?: () => void;
}

interface CloseResult {
  validated: { id: string; title: string; credit_reward: number; people: string[] }[];
  blocked: number;
  synced: number;
  contributions: number;
}

/**
 * « Clôturer la quête » : un choix pour toutes les sous-tâches pas faites (validées ou bloquées), puis la base
 * clôt la quête d'un coup (close_quest). Les récompenses suivent les règles habituelles : celles d'une tâche cochée
 * pour chaque tâche validée, puis celles de fin de quête.
 */
export function CloseQuestDialog({ quest, open, onOpenChange, onClosed }: Props) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const currentUser = useCurrentUser();
  const { grantXp, grantCredits } = useXpCredits();
  const distributeCompletionRewards = useQuestCompletionRewards();
  const [choice, setChoice] = useState<RemainingChoice | null>(null);
  const [busy, setBusy] = useState(false);

  const { data: tasks = [], isLoading } = useQuery({
    queryKey: ["quest-closing-tasks", quest.id],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("quest_subtasks")
        .select("id, status, external_source").eq("quest_id", quest.id);
      if (error) throw error;
      return (data ?? []) as { id: string; status: string | null; external_source: string | null }[];
    },
  });
  const summary = closingSummary(tasks);
  const needsChoice = summary.remaining > 0;

  const close = async () => {
    setBusy(true);
    const { data, error } = await (supabase as any).rpc("close_quest", {
      p_quest_id: quest.id, p_remaining: needsChoice ? choice : "block",
    });
    if (error) {
      setBusy(false);
      toast.error(t("questClosing.failed"), { description: error.message });
      return;
    }
    const res = data as CloseResult;
    // Tâches validées : mêmes récompenses que lorsqu'on coche une tâche (la contribution, elle, est déjà en base).
    for (const task of res.validated ?? []) {
      for (const person of task.people) {
        await grantXp(person, { type: XP_EVENT_TYPES.SUBTASK_COMPLETED, relatedEntityType: "quest_subtask", relatedEntityId: task.id }, true);
        if (task.credit_reward > 0) {
          await grantCredits(person, {
            type: CREDIT_TX_TYPES.QUEST_REWARD_EARNED, amount: task.credit_reward, source: `Subtask: ${task.title}`,
            relatedEntityType: "quest_subtask", relatedEntityId: task.id,
          }, true);
        }
      }
    }
    const { data: participants } = await supabase.from("quest_participants").select("user_id, status").eq("quest_id", quest.id);
    await distributeCompletionRewards(quest, (participants ?? []) as { user_id: string; status: string | null }[], currentUser.id);
    setBusy(false);
    toast.success(t("questClosing.done"), {
      description: t("questClosing.doneDetail", { validated: res.validated?.length ?? 0, blocked: res.blocked, contributions: res.contributions }),
    });
    qc.invalidateQueries({ predicate: (q) => JSON.stringify(q.queryKey).includes(quest.id) });
    qc.invalidateQueries({ queryKey: ["contribution-logs"] });
    onOpenChange(false);
    onClosed?.();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!busy) onOpenChange(o); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("questClosing.title")}</DialogTitle>
          <DialogDescription>{t("questClosing.hint")}</DialogDescription>
        </DialogHeader>

        {isLoading ? <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /> : (
          <div className="space-y-4 text-sm">
            <p className="text-muted-foreground">
              {summary.total === 0 ? t("questClosing.noTasks") : t("questClosing.summary", { done: summary.done, total: summary.total })}
            </p>
            {needsChoice && (
              <div className="space-y-2">
                <p className="font-medium">{t("questClosing.remaining", { count: summary.remaining })}</p>
                <RadioGroup value={choice ?? ""} onValueChange={(v) => setChoice(v as RemainingChoice)} className="space-y-2">
                  <label className="flex items-start gap-3 rounded-lg border border-border p-3 cursor-pointer has-[:checked]:border-primary">
                    <RadioGroupItem value="validate" className="mt-0.5" />
                    <span>
                      <span className="block font-medium">{t("questClosing.validate")}</span>
                      <span className="block text-xs text-muted-foreground">{t("questClosing.validateHint")}</span>
                    </span>
                  </label>
                  <label className="flex items-start gap-3 rounded-lg border border-border p-3 cursor-pointer has-[:checked]:border-primary">
                    <RadioGroupItem value="block" className="mt-0.5" />
                    <span>
                      <span className="block font-medium">{t("questClosing.block")}</span>
                      <span className="block text-xs text-muted-foreground">{t("questClosing.blockHint")}</span>
                    </span>
                  </label>
                </RadioGroup>
              </div>
            )}
            {summary.synced > 0 && <p className="text-xs text-muted-foreground">{t("questClosing.synced", { count: summary.synced })}</p>}
            <p className="text-xs text-muted-foreground">{t("questClosing.after")}</p>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>{t("questClosing.cancel")}</Button>
          <Button disabled={busy || isLoading || (needsChoice && !choice)} onClick={close}>
            {busy && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}{t("questClosing.confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
