import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Lightbulb, Send, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { QuestReturnDialog } from "@/components/quest/QuestReturnDialog";
import { useDataClient } from "@/components/viewAs/ViewAsContext";
import { decideQuestReturn, fetchQuestReturns, returnErrorKey, withdrawQuestReturn, type PendingReturn } from "@/lib/questReturns";

function Learning({ worked, failed }: { worked: string | null; failed: string | null }) {
  const { t } = useTranslation();
  return (
    <>
      {worked && <p className="whitespace-pre-line break-words"><span className="font-medium">{t("questReturns.worked")}</span> {worked}</p>}
      {failed && <p className="whitespace-pre-line break-words"><span className="font-medium">{t("questReturns.failedPart")}</span> {failed}</p>}
    </>
  );
}

/**
 * Retours entre une reprise et sa quête d'origine : sur l'originale, les apprentissages acceptés (pour tous) et les
 * retours à décider (« À traiter » mène à #retours) ; sur la reprise, le bouton d'envoi et ce qu'on a envoyé.
 * Muet tant que la base ne répond pas.
 */
export function QuestReturns({ questId, userId, canManage }: {
  questId: string;
  userId: string | undefined;
  /** Responsable de la quête, hors aperçu. */
  canManage: boolean;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { client, key } = useDataClient();
  const { hash } = useLocation();
  const ref = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const { data } = useQuery({
    queryKey: key(["quest-returns", questId, userId ?? null]),
    queryFn: () => fetchQuestReturns(questId, client),
    retry: false,
  });
  const pending = canManage ? data?.pending ?? [] : [];
  const toDecide = pending.length > 0;
  useEffect(() => {
    if (hash === "#retours" && toDecide) ref.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [hash, toDecide]);

  if (!data) return null;
  const sent = canManage ? data.sent : [];
  const canSend = canManage && data.can_send;
  if (!toDecide && !sent.length && !canSend && !data.learnings.length) return null;

  const refresh = () => {
    qc.invalidateQueries({ predicate: (q) => q.queryKey.includes("quest-returns") });
    qc.invalidateQueries({ queryKey: ["quest-subtasks", questId] });
    qc.invalidateQueries({ queryKey: ["home-pending-actions"] });
  };
  const run = async (action: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await action();
      toast.success(t(done));
    } catch (e: any) {
      const known = returnErrorKey(e?.message);
      toast.error(t("questReturns.decideFailed"), { description: known ? t(known) : e?.message });
    } finally {
      // Même après un refus : le texte actuel ou l'état a pu changer.
      refresh();
      setBusy(false);
    }
  };
  const decide = (r: PendingReturn, accept: boolean) =>
    run(() => decideQuestReturn(r.id, accept, r.current?.seen ?? null), accept ? `questReturns.accepted.${r.kind}` : "questReturns.declined");
  const origin = (from: { id: string; title: string } | null) =>
    from ? <Link to={`/quests/${from.id}`} className="font-medium hover:underline">{from.title}</Link> : <span>{t("questReturns.someReprise")}</span>;
  const version = (label: string, x: { title: string | null; description: string | null }, tone: string) => (
    <div className={`rounded px-2 py-1 ${tone}`}>
      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="font-medium break-words">{x.title}</p>
      {x.description && <p className="whitespace-pre-line break-words text-xs">{x.description}</p>}
    </div>
  );

  return (
    <section id="retours" ref={ref} className="mt-4 max-w-2xl scroll-mt-20 space-y-4 text-sm" aria-label={t("questReturns.section")}>
      {toDecide && (
        <div className="space-y-3 rounded-xl border border-primary/30 bg-primary/5 p-4">
          <h2 className="flex items-center gap-2 font-semibold">
            <Lightbulb className="h-4 w-4 text-primary" aria-hidden />{t("questReturns.pendingTitle", { count: pending.length })}
          </h2>
          <p className="text-xs text-muted-foreground">{t("questReturns.pendingIntro")}</p>
          {pending.map((r) => (
            <article key={r.id} className="space-y-2 rounded-lg border border-border bg-card p-3">
              <p className="text-xs text-muted-foreground">{origin(r.from)} · {t(`questReturns.kinds.${r.kind}`)}</p>
              {r.kind === "learning" ? <Learning worked={r.worked} failed={r.failed} />
                : r.kind === "task_new" ? version(t("questReturns.proposed"), r, "bg-primary/10")
                : r.current ? (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {version(t("questReturns.current"), r.current, "bg-muted/60")}
                    {version(t("questReturns.proposed"), r, "bg-primary/10")}
                  </div>
                ) : <p className="text-muted-foreground">{t("questReturns.errors.task_gone")}</p>}
              <div className="flex flex-wrap gap-2">
                {(r.kind !== "task_edit" || r.current) && (
                  <Button size="sm" disabled={busy} onClick={() => decide(r, true)}>
                    <Check className="h-4 w-4 mr-1" aria-hidden />{t(`questReturns.accept.${r.kind}`)}
                  </Button>
                )}
                <Button size="sm" variant="outline" disabled={busy} onClick={() => decide(r, false)}>
                  <X className="h-4 w-4 mr-1" aria-hidden />{t("questReturns.decline")}
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}

      {data.learnings.length > 0 && (
        <details>
          <summary className="cursor-pointer font-medium">{t("questReturns.learnings", { count: data.learnings.length })}</summary>
          <ul className="mt-2 divide-y divide-border rounded-lg border border-border">
            {data.learnings.map((l) => (
              <li key={l.id} className="space-y-1 px-3 py-2">
                <Learning worked={l.worked} failed={l.failed} />
                <p className="text-xs text-muted-foreground">
                  {origin(l.from)}
                  {canManage && (
                    <button type="button" className="ml-2 underline-offset-2 hover:underline" disabled={busy}
                      onClick={() => run(() => decideQuestReturn(l.id, false), "questReturns.hidden")}>{t("questReturns.hide")}</button>
                  )}
                </p>
              </li>
            ))}
          </ul>
        </details>
      )}

      {canSend && (
        <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
          <Send className="h-4 w-4 mr-1" aria-hidden />{t("questReturns.action")}
        </Button>
      )}
      {sent.length > 0 && (
        <details>
          <summary className="cursor-pointer text-muted-foreground">{t("questReturns.sent", { count: sent.length })}</summary>
          <ul className="mt-2 divide-y divide-border rounded-lg border border-border">
            {sent.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                <span className="min-w-0 flex-1 truncate">{s.title ?? s.worked ?? s.failed}</span>
                <span className="text-xs text-muted-foreground">{t(`questReturns.status.${s.status}`)}</span>
                {(s.status === "pending" || (s.kind === "learning" && s.status === "accepted")) && (
                  <button type="button" className="text-xs underline-offset-2 hover:underline" disabled={busy}
                    onClick={() => run(() => withdrawQuestReturn(s.id), "questReturns.withdrawn")}>{t("questReturns.withdraw")}</button>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
      {open && <QuestReturnDialog questId={questId} tasks={data.tasks} sourceClosed={data.source_closed} onClose={() => setOpen(false)} onSent={refresh} />}
    </section>
  );
}
