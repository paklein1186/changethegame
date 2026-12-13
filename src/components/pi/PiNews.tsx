import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ArrowRight, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useMyJourneys } from "@/hooks/useMyJourneys";
import { PI_NEWS_KEY, usePiNews } from "@/hooks/usePiNews";
import { nextStep, stepHref } from "@/lib/journeys";
import { newsLine, splitNews, type PiNews as PiNewsData, type PiNewsAction, type PiNewsLine } from "@/lib/piNews";

type Line = PiNewsLine & { id: string };

/**
 * Ce que Pi dit en s'ouvrant, avant toute conversation : « depuis votre dernière visite », puis ce qui est en cours,
 * et une question quand une information du profil manque. L'ouverture compte comme une visite (pi_news_mark_seen) ;
 * ce qui est affiché reste tel quel jusqu'à la prochaine ouverture.
 */
export function PiNews({ userId, onNavigate }: { userId: string; onNavigate: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data } = usePiNews(userId);
  const { data: journeys = [] } = useMyJourneys(userId);
  const [snapshot, setSnapshot] = useState<PiNewsData | null>(null);
  const [running, setRunning] = useState(false);
  const marked = useRef(false);

  useEffect(() => {
    if (data && !snapshot) setSnapshot(data);
  }, [data, snapshot]);

  useEffect(() => {
    if (!snapshot || marked.current) return;
    marked.current = true;
    const timer = window.setTimeout(async () => {
      await (supabase as any).rpc("pi_news_mark_seen");
      qc.invalidateQueries({ queryKey: PI_NEWS_KEY(userId) });
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [snapshot, qc, userId]);

  const toLines = (items: PiNewsData["items"]): Line[] =>
    items.flatMap((it) => {
      const line = newsLine(it, !!snapshot?.has_assistant, userId);
      return line ? [{ ...line, id: `${it.kind}:${it.ref_id ?? ""}` }] : [];
    });
  const { fresh, ongoing } = splitNews(snapshot);
  const freshLines = toLines(fresh);
  const ongoingLines = toLines(ongoing);

  // Une information du profil qui manque, posée comme une question (parcours « profil », étape suivante).
  const profile = journeys.find((j) => j.journey === "profile");
  const step = profile ? nextStep(profile) : undefined;
  const askHref = profile && step ? stepHref(profile, step, userId) : null;
  const ask = step && askHref ? { key: step.key, href: askHref } : null;

  if (!snapshot || (!freshLines.length && !ongoingLines.length && !ask)) return null;

  const run = async (action: PiNewsAction) => {
    if (action.type === "link") {
      navigate(action.href);
      onNavigate();
      return;
    }
    if (action.type === "analyse") {
      setRunning(true);
      try {
        const { error } = await supabase.functions.invoke("opportunity-engine", { body: { mode: "profile" } });
        if (error) throw error;
        toast.success(t("piNews.analysed"));
        qc.invalidateQueries({ queryKey: ["capabilities"] });
        qc.invalidateQueries({ queryKey: PI_NEWS_KEY(userId) });
      } catch {
        toast.error(t("capabilities.analyseFailed"));
      } finally {
        setRunning(false);
      }
    }
  };

  const renderLine = (l: Line) => (
    <li key={l.id} className="flex flex-col gap-1">
      <span>{t(l.textKey, l.params)}</span>
      <button
        type="button"
        onClick={() => run(l.action)}
        disabled={l.action.type === "analyse" && running}
        className="inline-flex w-fit items-center gap-1 text-xs font-medium text-primary hover:underline disabled:opacity-60"
      >
        {l.action.type === "analyse" && running ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
        {t(l.action.labelKey)}
        <ArrowRight className="h-3 w-3" aria-hidden />
      </button>
    </li>
  );

  return (
    <div className="mb-3 flex justify-start gap-2" data-testid="pi-news">
      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10">
        <span className="text-xs font-bold text-primary">π</span>
      </div>
      <div className="max-w-[85%] space-y-3 rounded-2xl bg-muted px-3.5 py-2.5 text-sm text-foreground">
        {freshLines.length > 0 && (
          <section aria-label={t("piNews.sinceLastVisit")}>
            <p className="mb-1.5 text-xs font-semibold text-muted-foreground">{t("piNews.sinceLastVisit")}</p>
            <ul className="space-y-2">{freshLines.map(renderLine)}</ul>
          </section>
        )}
        {ongoingLines.length > 0 && (
          <section aria-label={t("piNews.ongoing")}>
            <p className="mb-1.5 text-xs font-semibold text-muted-foreground">{t("piNews.ongoing")}</p>
            <ul className="space-y-2">{ongoingLines.map(renderLine)}</ul>
          </section>
        )}
        {ask && (
          <section aria-label={t("piNews.question")}>
            <p className="mb-1.5 text-xs font-semibold text-muted-foreground">{t("piNews.question")}</p>
            <ul className="space-y-2">
              {renderLine({ id: `ask:${ask.key}`, textKey: `piNews.ask.${ask.key}`, params: {},
                action: { type: "link", href: ask.href, labelKey: "piNews.answer" } })}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
