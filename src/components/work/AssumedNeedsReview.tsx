import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronUp, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { acceptNeedSuggestions, groupAssumedNeeds, type AssumedNeed } from "@/lib/assumedNeeds";

const db = supabase as any;
const SHOWN = 5;

/**
 * Mon espace › Mon assistant : tous les besoins supposés qui attendent l'avis de la personne, quête par quête
 * (PA, 2026-12-14). L'assistant les a détectés ; chacun s'ajoute ou s'écarte, ou toute une quête d'un coup.
 */
export function AssumedNeedsReview({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [openQuest, setOpenQuest] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const key = ["assumed-needs-review", userId];

  const { data } = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data: rows } = await db.from("need_suggestions")
        .select("id, quest_id, label, category, kind, reason, priority").eq("status", "suggested")
        .order("created_at", { ascending: false }).limit(2000);
      const groups = groupAssumedNeeds((rows ?? []) as AssumedNeed[]);
      const ids = groups.map((g) => g.questId);
      const titles: Record<string, string> = {};
      for (let i = 0; i < ids.length; i += 200) {
        const { data: qs } = await supabase.from("quests").select("id, title").in("id", ids.slice(i, i + 200));
        for (const q of qs ?? []) titles[q.id] = q.title;
      }
      // Seules les quêtes que la personne voit encore.
      return { groups: groups.filter((g) => titles[g.questId]), titles };
    },
    staleTime: 60_000,
  });
  const groups = data?.groups ?? [];
  if (!groups.length) return null;
  const total = groups.reduce((s, g) => s + g.items.length, 0);

  const refresh = (questId: string) => {
    qc.invalidateQueries({ queryKey: key });
    qc.invalidateQueries({ queryKey: ["need-suggestions", questId] });
    qc.invalidateQueries({ queryKey: ["quest-needs", questId] });
    qc.invalidateQueries({ queryKey: ["pi-news"] });
  };
  const accept = async (n: AssumedNeed) => {
    setBusy(n.id);
    const { error } = await db.rpc("accept_need_suggestion", { _suggestion_id: n.id });
    setBusy(null);
    if (error) toast.error(t("needSuggestions.failed")); else { toast.success(t("needSuggestions.added")); refresh(n.quest_id); }
  };
  const acceptAll = async (g: { questId: string; items: AssumedNeed[] }) => {
    setBusy(g.questId);
    const { added, failed } = await acceptNeedSuggestions((id) => db.rpc("accept_need_suggestion", { _suggestion_id: id }), g.items.map((n) => n.id));
    setBusy(null);
    if (!failed) toast.success(t("needSuggestions.addedAll", { count: added }));
    else if (added) toast.warning(t("needSuggestions.addedPartly", { added, failed }));
    else toast.error(t("needSuggestions.failed"));
    refresh(g.questId);
  };
  const dismiss = async (ids: string[], questId: string) => {
    setBusy(ids.length > 1 ? questId : ids[0]);
    const { data: done, error } = await db.from("need_suggestions").update({ status: "dismissed" }).in("id", ids).select("id");
    setBusy(null);
    if (error || !done?.length) toast.error(t("needSuggestions.failed")); else refresh(questId);
  };

  return (
    <section id="besoins" className="space-y-3 scroll-mt-24">
      <div>
        <h3 className="font-display font-semibold">{t("assumedNeedsReview.title", { count: total })}</h3>
        <p className="text-sm text-muted-foreground">{t("assumedNeedsReview.intro", { count: groups.length })}</p>
      </div>
      <ul className="space-y-2">
        {groups.map((g) => {
          const isOpen = openQuest === g.questId;
          const shown = expanded[g.questId] ? g.items : g.items.slice(0, SHOWN);
          return (
            <li key={g.questId} className="rounded-xl border border-border bg-card">
              <button type="button" aria-expanded={isOpen} onClick={() => setOpenQuest(isOpen ? null : g.questId)}
                className="flex w-full items-center gap-3 rounded-xl p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{data!.titles[g.questId]}</span>
                <Badge variant="secondary" className="tabular-nums">{g.items.length}</Badge>
                {isOpen ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
              </button>
              {isOpen && (
                <div className="space-y-2 border-t border-border p-3">
                  <ul className="space-y-1.5">
                    {shown.map((n) => (
                      <li key={n.id} className="flex items-start gap-2 rounded-lg border border-border p-2.5">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium">
                            {n.label}{" "}
                            <Badge variant="outline" className="ml-1 text-[10px]">{t(`matchOpportunities.category.${n.category}`, n.category)}</Badge>
                            {n.priority === 1 && <Badge className="ml-1 text-[10px]">{t("needSuggestions.urgent")}</Badge>}
                          </p>
                          {n.reason && <p className="mt-0.5 text-xs text-muted-foreground">{n.reason}</p>}
                        </div>
                        <Button size="sm" className="h-7 shrink-0 gap-1 text-xs" disabled={busy === n.id} onClick={() => void accept(n)}>
                          <Plus className="h-3.5 w-3.5" />{t("needSuggestions.add")}
                        </Button>
                        <Button size="sm" variant="ghost" className="h-7 shrink-0 text-xs" disabled={busy === n.id}
                          onClick={() => void dismiss([n.id], g.questId)} aria-label={t("needSuggestions.dismiss")}>
                          <X className="h-3.5 w-3.5" />
                        </Button>
                      </li>
                    ))}
                  </ul>
                  <div className="flex flex-wrap items-center gap-2">
                    {g.items.length > SHOWN && (
                      <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setExpanded((e) => ({ ...e, [g.questId]: !e[g.questId] }))}>
                        {expanded[g.questId] ? t("assumedNeedsReview.less") : t("assumedNeedsReview.more", { count: g.items.length - SHOWN })}
                      </Button>
                    )}
                    {g.items.length > 1 && (
                      <Button size="sm" className="h-7 gap-1 text-xs" disabled={busy === g.questId} onClick={() => void acceptAll(g)}>
                        <Plus className="h-3.5 w-3.5" />{t("needSuggestions.addAll", { count: g.items.length })}
                      </Button>
                    )}
                    <Button size="sm" variant="outline" className="h-7 text-xs" disabled={busy === g.questId}
                      onClick={() => void dismiss(g.items.map((n) => n.id), g.questId)}>
                      {t("assumedNeedsReview.dismissAll")}
                    </Button>
                    <Link to={`/quests/${g.questId}?tab=work`} className="text-xs text-primary hover:underline">{t("assumedNeedsReview.openQuest")}</Link>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
