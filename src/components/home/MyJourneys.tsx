import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMyJourneys } from "@/hooks/useMyJourneys";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useLocation } from "react-router-dom";
import { ArrowRight, ArrowUpRight, Check, Clock, Copy, Route, SkipForward } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { JOURNEYS_ANCHOR, entityHref, groupJourneys, isOptional, isRequired, isWaiting, nextStep, progress, stepHref, type Journey, type JourneyStep } from "@/lib/journeys";

const SHOWN = 3;
const NETWORKS_SHOWN = 5;

/**
 * Passer une étape, ou la reprendre (PA, 2026-12-13). Seul le choix de la personne est écrit (journey_step_skips,
 * lisible par elle seule) ; l'étape n'est jamais cochée, et my_journeys() la marque « skipped ».
 */
function useSkipStep(userId: string) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (j: Journey, step: JourneyStep, skip: boolean) => {
    const id = `${j.journey}:${j.context_id ?? ""}:${step.key}`;
    if (busy) return;
    setBusy(id);
    try {
      const row = { journey: j.journey, context_key: j.context_id ?? "", step_key: step.key };
      const table = (supabase as any).from("journey_step_skips");
      const { data, error } = skip
        ? await table.insert(row).select("step_key")
        : await table.delete().eq("journey", row.journey).eq("context_key", row.context_key).eq("step_key", row.step_key).select("step_key");
      if (error || !data?.length) {
        console.error("journey_step_skips", error ?? "aucune ligne", row);
        toast.error(t("myJourneys.skipFailed"));
        return;
      }
      await qc.invalidateQueries({ queryKey: ["my-journeys", userId] });
    } finally {
      setBusy(null);
    }
  };
  return { run, busy };
}

function JourneyCard({ j, userId }: { j: Journey; userId: string }) {
  const { t } = useTranslation();
  const { run, busy } = useSkipStep(userId);
  const next = nextStep(j);
  const { done, total } = progress(j);
  const title = t(`myJourneys.titles.${j.journey}${j.context_type === "PROFILE" || j.context_type === "DRAFT" ? "_own" : ""}`, {
    name: j.context_name || t("integrateNetwork.drafts.untitled"), ref: j.ref_name ?? "",
  });
  const href = next ? stepHref(j, next, userId) : null;
  const page = entityHref(j);
  const waiting = next ? isWaiting(j, next) : false;

  return (
    <li className="rounded-xl border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <h3 className="min-w-0 text-sm font-semibold text-foreground">
          {page ? (
            <Link to={page} className="group/title hover:text-primary" title={t("myJourneys.openPage")}>
              {title}
              <ArrowUpRight aria-hidden className="ml-1 inline h-3.5 w-3.5 align-[-2px] text-muted-foreground group-hover/title:text-primary" />
              <span className="sr-only"> — {t("myJourneys.openPage")}</span>
            </Link>
          ) : title}
        </h3>
        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{t("myJourneys.progress", { done, total })}</span>
      </div>
      <ol className="mt-3 flex gap-1" aria-hidden="true">
        {j.steps.filter((s) => isRequired(j, s)).map((s) => (
          <li key={s.key} className={cn("h-1.5 flex-1 rounded-full", s.done ? "bg-primary" : s === next ? "bg-primary/40" : "bg-muted")} />
        ))}
      </ol>
      <ul className="mt-3 space-y-1 text-xs">
        {j.steps.map((s) => {
          const label = t(`myJourneys.steps.${j.journey}.${s.key}`);
          const working = busy === `${j.journey}:${j.context_id ?? ""}:${s.key}`;
          return (
            <li key={s.key} className={cn("group/step flex items-center gap-1.5", s.done || s.skipped ? "text-muted-foreground" : s === next ? "text-foreground font-medium" : "text-muted-foreground/70")}>
              {s.done ? <Check className="h-3.5 w-3.5 shrink-0 text-primary" />
                : s.skipped ? <SkipForward className="h-3.5 w-3.5 shrink-0" />
                : isWaiting(j, s) ? <Clock className="h-3.5 w-3.5 shrink-0" />
                : <span className="h-3.5 w-3.5 shrink-0 rounded-full border border-current" />}
              <span className={cn(s.skipped && "line-through decoration-muted-foreground/50")}>{label}</span>
              {s.skipped ? <span className="text-muted-foreground/70">{t("myJourneys.skipped")}</span>
                : isOptional(j, s) && <span className="text-muted-foreground/70">{t("myJourneys.optional")}</span>}
              {/* L'étape en cours se passe par le bouton à côté de son action (PA, 2026-12-13 : caché au survol, on ne le voyait pas). */}
              {!s.done && s !== next && (
                <button type="button" disabled={!!busy} onClick={() => run(j, s, !s.skipped)}
                  aria-label={t(s.skipped ? "myJourneys.resumeLabel" : "myJourneys.skipLabel", { step: label })}
                  className="ml-auto shrink-0 text-[11px] font-normal text-muted-foreground underline-offset-2 hover:text-foreground hover:underline disabled:opacity-50">
                  {working ? "…" : t(s.skipped ? "myJourneys.resume" : "myJourneys.skip")}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {next && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {href ? (
            <Button asChild size="sm" variant="outline">
              <Link to={href}>{t(`myJourneys.actions.${j.journey}.${next.key}`)}<ArrowRight className="ml-1.5 h-3.5 w-3.5" /></Link>
            </Button>
          ) : (
            <p className="text-xs text-muted-foreground">{t(waiting ? `myJourneys.waiting.${j.journey}.${next.key}` : "myJourneys.waiting.default")}</p>
          )}
          <Button size="sm" variant="ghost" className="text-muted-foreground" disabled={!!busy} onClick={() => run(j, next, true)}
            aria-label={t("myJourneys.skipLabel", { step: t(`myJourneys.steps.${j.journey}.${next.key}`) })}>
            <SkipForward className="mr-1.5 h-3.5 w-3.5" />
            {busy === `${j.journey}:${j.context_id ?? ""}:${next.key}` ? "…" : t("myJourneys.skipThis")}
          </Button>
        </div>
      )}
    </li>
  );
}

/** Tous les réseaux intégrés dans une carte : une ligne par réseau, avec ce qui lui manque et le lien pour le faire. */
function NetworksCard({ journeys, userId }: { journeys: Journey[]; userId: string }) {
  const { t } = useTranslation();
  const [all, setAll] = useState(false);
  const shown = all ? journeys : journeys.slice(0, NETWORKS_SHOWN);
  return (
    <li className="rounded-xl border border-border bg-card p-4 md:col-span-2">
      <div className="flex items-start justify-between gap-3">
        <h3 className="min-w-0 text-sm font-semibold text-foreground">{t("myJourneys.networks.title")}</h3>
        <span className="shrink-0 text-xs text-muted-foreground">{t("myJourneys.networks.count", { count: journeys.length })}</span>
      </div>
      <ul className="mt-3 divide-y divide-border">
        {shown.map((j) => {
          const next = nextStep(j);
          const { done, total } = progress(j);
          const href = next ? stepHref(j, next, userId) : null;
          const name = j.context_name || t("integrateNetwork.drafts.untitled");
          return (
            <li key={`${j.context_type}:${j.context_id}:${j.ref_id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
              {j.context_type === "GUILD" && j.context_id ? (
                <Link to={`/guilds/${j.context_id}`} className="min-w-0 flex-1 truncate text-sm font-medium text-foreground hover:text-primary">{name}</Link>
              ) : (
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{name}</span>
              )}
              <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{t("myJourneys.progress", { done, total })}</span>
              {j.steps.some((s) => s.key === "first_quest" && !s.done) && (
                <button
                  type="button"
                  className="inline-flex shrink-0 items-center text-xs text-muted-foreground hover:text-foreground"
                  onClick={() => navigator.clipboard.writeText(t("myJourneys.networks.askMissions", { name }))
                    .then(() => toast.success(t("myJourneys.networks.askMissionsCopied")))}
                >
                  <Copy className="mr-1 h-3 w-3" />{t("myJourneys.networks.askMissionsLabel")}
                </button>
              )}
              {next && (href ? (
                <Link to={href} className="inline-flex shrink-0 items-center text-xs font-medium text-primary hover:underline">
                  {t(`myJourneys.actions.network.${next.key}`)}<ArrowRight className="ml-1 h-3 w-3" />
                </Link>
              ) : (
                <span className="shrink-0 text-xs text-muted-foreground">{t(`myJourneys.steps.network.${next.key}`)}</span>
              ))}
            </li>
          );
        })}
      </ul>
      {journeys.length > NETWORKS_SHOWN && (
        <Button variant="ghost" size="sm" className="mt-1" onClick={() => setAll((v) => !v)}>
          {all ? t("myJourneys.showLess") : t("myJourneys.networks.showAll", { count: journeys.length })}
        </Button>
      )}
    </li>
  );
}

/**
 * « Mes parcours » : remplace les jalons génériques (décision de PA, 11/12). Caché quand aucun parcours n'est en cours.
 */
export function MyJourneys({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const [all, setAll] = useState(false);
  const { data = [] } = useMyJourneys(userId);
  const { hash } = useLocation();
  const ref = useRef<HTMLElement>(null);
  const hasJourneys = data.length > 0;

  // L'ancienne page des jalons et ses notifications mènent ici (/#parcours) : on y descend une fois les parcours chargés.
  useEffect(() => {
    if (hasJourneys && hash === `#${JOURNEYS_ANCHOR}`) ref.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [hasJourneys, hash]);

  if (!hasJourneys) return null;
  const items = groupJourneys(data);
  const shown = all ? items : items.slice(0, SHOWN);

  return (
    <section ref={ref} id={JOURNEYS_ANCHOR} aria-labelledby="my-journeys-title" className="scroll-mt-20">
      <h2 id="my-journeys-title" className="mb-3 flex items-center gap-2 text-base font-semibold text-foreground">
        <Route className="h-4 w-4 text-primary" />{t("myJourneys.title")}
      </h2>
      <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {shown.map((item) => item.kind === "networks"
          ? <NetworksCard key="networks" journeys={item.journeys} userId={userId} />
          : <JourneyCard key={`${item.journey.journey}:${item.journey.context_id}:${item.journey.ref_id}`} j={item.journey} userId={userId} />)}
      </ul>
      {items.length > SHOWN && (
        <Button variant="ghost" size="sm" className="mt-2" onClick={() => setAll((v) => !v)}>
          {all ? t("myJourneys.showLess") : t("myJourneys.showAll", { count: items.length })}
        </Button>
      )}
    </section>
  );
}
