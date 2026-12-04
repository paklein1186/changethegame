import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { CheckCircle2, Loader2, Pencil } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";

/**
 * Terminer une quête et dire qui l'a réalisée (décisions de PA, 2026-12-04) : ses responsables la déclarent terminée,
 * « Réalisée par » est proposé puis ajusté parmi les personnes liées à la quête, et rien n'est versé à cette étape.
 * La base décide (complete_quest) ; l'écran ne fait que proposer.
 */

export interface CompletionCandidate {
  user_id: string;
  is_creator: boolean;
  participant_status: string | null;
  subtasks_done: number;
  contributions: number;
  suggested: boolean;
  credited: boolean;
}

interface Person { user_id: string; name: string | null; avatar_url: string | null }

const creditsKey = (questId: string) => ["quest-completion-credits", questId];

async function profilesOf(ids: string[]): Promise<Map<string, Person>> {
  if (ids.length === 0) return new Map();
  const { data } = await supabase.from("profiles_public").select("user_id, name, avatar_url").in("user_id", ids);
  return new Map(((data ?? []) as Person[]).map((p) => [p.user_id, p]));
}

/** Cochés à l'ouverture : la liste déjà enregistrée si la quête est terminée, sinon les personnes proposées. */
export function initialSelection(candidates: CompletionCandidate[]): Set<string> {
  const credited = candidates.filter((c) => c.credited);
  return new Set((credited.length > 0 ? credited : candidates.filter((c) => c.suggested)).map((c) => c.user_id));
}

/** Ce qui relie la personne à la quête, en clés de traduction. */
export function candidateReasons(c: CompletionCandidate): { key: string; count?: number }[] {
  const reasons: { key: string; count?: number }[] = [];
  if (c.is_creator) reasons.push({ key: "creator" });
  if (c.participant_status === "ACCEPTED" || c.participant_status === "APPROVED") reasons.push({ key: "participant" });
  else if (c.participant_status === "PENDING") reasons.push({ key: "pending" });
  if (c.subtasks_done > 0) reasons.push({ key: "subtasks", count: c.subtasks_done });
  if (c.contributions > 0) reasons.push({ key: "contributions", count: c.contributions });
  if (reasons.length === 0) reasons.push({ key: "assigned" });
  return reasons;
}

function initials(name: string | null) {
  return (name ?? "?").split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
}

function CompleteQuestDialog({ questId, open, onOpenChange, alreadyCompleted }: {
  questId: string; open: boolean; onOpenChange: (open: boolean) => void; alreadyCompleted: boolean;
}) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const [saving, setSaving] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["quest-completion-candidates", questId],
    enabled: open,
    queryFn: async () => {
      const { data: rows, error } = await (supabase as any).rpc("quest_completion_candidates", { p_quest_id: questId });
      if (error) throw error;
      const candidates = (rows ?? []) as CompletionCandidate[];
      const people = await profilesOf(candidates.map((c) => c.user_id));
      // Proposés d'abord, puis par nom.
      candidates.sort((a, b) => Number(b.suggested) - Number(a.suggested)
        || (people.get(a.user_id)?.name ?? "").localeCompare(people.get(b.user_id)?.name ?? ""));
      return { candidates, people };
    },
  });
  const candidates = data?.candidates ?? [];
  const chosen = selected ?? initialSelection(candidates);

  const toggle = (id: string) => {
    const next = new Set(chosen);
    if (next.has(id)) next.delete(id); else next.add(id);
    setSelected(next);
  };

  const close = (next: boolean) => { if (!next) setSelected(null); onOpenChange(next); };

  const save = async () => {
    setSaving(true);
    const { error } = await (supabase as any).rpc("complete_quest", { p_quest_id: questId, p_user_ids: [...chosen] });
    setSaving(false);
    if (error) {
      toast({ title: t("questCompletion.notSaved"), description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: alreadyCompleted ? t("questCompletion.listSaved") : t("questCompletion.completed") });
    qc.invalidateQueries({ queryKey: ["quest", questId] });
    qc.invalidateQueries({ queryKey: creditsKey(questId) });
    qc.invalidateQueries({ queryKey: ["quest-completion-candidates", questId] });
    close(false);
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{alreadyCompleted ? t("questCompletion.editTitle") : t("questCompletion.title")}</DialogTitle>
          <DialogDescription>{t("questCompletion.intro")}</DialogDescription>
        </DialogHeader>
        {isLoading ? (
          <Loader2 className="h-5 w-5 animate-spin mx-auto my-6 text-muted-foreground" />
        ) : (
          <ul className="max-h-80 overflow-y-auto divide-y divide-border rounded-md border border-border">
            {candidates.map((c) => {
              const person = data?.people.get(c.user_id);
              const id = `credit-${c.user_id}`;
              return (
                <li key={c.user_id} className="flex items-center gap-3 px-3 py-2">
                  <Checkbox id={id} checked={chosen.has(c.user_id)} onCheckedChange={() => toggle(c.user_id)} />
                  <Avatar className="h-7 w-7">
                    <AvatarImage src={person?.avatar_url ?? undefined} />
                    <AvatarFallback className="text-[10px]">{initials(person?.name ?? null)}</AvatarFallback>
                  </Avatar>
                  <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer">
                    <span className="block text-sm font-medium truncate">{person?.name || t("questCompletion.unnamed")}</span>
                    <span className="block text-xs text-muted-foreground">
                      {candidateReasons(c).map((r) => t(`questCompletion.reasons.${r.key}`, { count: r.count })).join(" · ")}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
        <p className="text-xs text-muted-foreground">{t("questCompletion.noReward")}</p>
        <DialogFooter>
          <Button variant="outline" onClick={() => close(false)}>{t("questCompletion.cancel")}</Button>
          <Button onClick={save} disabled={saving || isLoading || chosen.size === 0}>
            {saving && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}
            {alreadyCompleted ? t("questCompletion.saveList") : t("questCompletion.confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Bouton des responsables, pour une quête en cours. */
export function CompleteQuestButton({ questId }: { questId: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        <CheckCircle2 className="h-4 w-4 mr-1" /> {t("questCompletion.markCompleted")}
      </Button>
      <CompleteQuestDialog questId={questId} open={open} onOpenChange={setOpen} alreadyCompleted={false} />
    </>
  );
}

/** Bandeau d'une quête terminée : qui l'a réalisée, et correction de la liste par ses responsables. */
export function QuestCompletedBy({ questId, canEdit }: { questId: string; canEdit: boolean }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const { data: people = [] } = useQuery({
    queryKey: creditsKey(questId),
    queryFn: async () => {
      const { data } = await supabase.from("quest_completion_credits" as any).select("user_id").eq("quest_id", questId);
      const ids = ((data ?? []) as unknown as { user_id: string }[]).map((r) => r.user_id);
      const map = await profilesOf(ids);
      return ids.map((id) => map.get(id) ?? { user_id: id, name: null, avatar_url: null })
        .sort((a, b) => (a.name ?? "").localeCompare(b.name ?? ""));
    },
  });

  return (
    <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
      <span className="flex items-center gap-1.5 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 className="h-4 w-4" /> {t("questCompletion.completedBadge")}
      </span>
      {people.length > 0 && (
        <span className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">{t("questCompletion.doneBy")}</span>
          {people.map((p) => (
            <Link key={p.user_id} to={`/users/${p.user_id}`} className="flex items-center gap-1.5 hover:underline">
              <Avatar className="h-6 w-6">
                <AvatarImage src={p.avatar_url ?? undefined} />
                <AvatarFallback className="text-[9px]">{initials(p.name)}</AvatarFallback>
              </Avatar>
              {p.name || t("questCompletion.unnamed")}
            </Link>
          ))}
        </span>
      )}
      {canEdit && (
        <Button size="sm" variant="ghost" className="ml-auto h-7 text-xs" onClick={() => setOpen(true)}>
          <Pencil className="h-3 w-3 mr-1" /> {people.length > 0 ? t("questCompletion.editList") : t("questCompletion.addList")}
        </Button>
      )}
      {canEdit && <CompleteQuestDialog questId={questId} open={open} onOpenChange={setOpen} alreadyCompleted />}
    </div>
  );
}
