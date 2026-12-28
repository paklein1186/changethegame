import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, CheckCheck, ChevronLeft, ChevronRight, Layers, ListChecks, Loader2, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Revue des propositions de l'assistant (PA, 28/12) : une à une, comme un assistant pas à pas, ou en liste avec une
 * sélection et des actions groupées. Le mode choisi est gardé sur l'appareil ; par défaut, une à une.
 */
export type ReviewMode = "steps" | "list";

export function useReviewMode(key: string): [ReviewMode, (m: ReviewMode) => void] {
  const read = (): ReviewMode => {
    try { return localStorage.getItem(key) === "list" ? "list" : "steps"; } catch { return "steps"; }
  };
  const [mode, setMode] = useState<ReviewMode>(read);
  const set = (m: ReviewMode) => {
    setMode(m);
    try { localStorage.setItem(key, m); } catch { /* stockage indisponible : le choix vaut pour la visite */ }
  };
  return [mode, set];
}

export function ReviewModeSwitch({ mode, onChange }: { mode: ReviewMode; onChange: (m: ReviewMode) => void }) {
  const { t } = useTranslation();
  const item = (m: ReviewMode, Icon: typeof Layers, label: string) => (
    <button type="button" aria-pressed={mode === m} onClick={() => onChange(m)}
      className={cn("inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-none",
        mode === m ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
      <Icon className="h-3.5 w-3.5" />{label}
    </button>
  );
  return (
    <div role="group" aria-label={t("assistantTab.review.mode")} className="flex w-full rounded-lg border border-border bg-card p-0.5 sm:w-auto">
      {item("steps", Layers, t("assistantTab.review.steps"))}
      {item("list", ListChecks, t("assistantTab.review.list"))}
    </div>
  );
}

export function ReviewProgress({ index, total, onPrev, onNext }: { index: number; total: number; onPrev: () => void; onNext: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Button type="button" size="icon" variant="ghost" className="h-9 w-9" disabled={index === 0} onClick={onPrev} aria-label={t("assistantTab.review.prev")}>
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <p className="flex-1 text-center text-sm tabular-nums text-muted-foreground" aria-live="polite">
          {t("assistantTab.review.position", { n: index + 1, total })}
        </p>
        <Button type="button" size="sm" variant="ghost" className="h-9 gap-1" disabled={index >= total - 1} onClick={onNext}>
          {t("assistantTab.review.skip")}<ChevronRight className="h-4 w-4" />
        </Button>
      </div>
      <div className="h-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
        <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${((index + 1) / Math.max(total, 1)) * 100}%` }} />
      </div>
    </div>
  );
}

const ICONS = { check: Check, x: X, plus: Plus, done: CheckCheck };

/** Barre des actions groupées, collée en bas de l'écran tant qu'une sélection existe. */
export function BulkBar({ count, busy, onClear, actions }: {
  count: number;
  busy: boolean;
  onClear: () => void;
  actions: { label: string; icon: keyof typeof ICONS; variant?: "default" | "outline" | "ghost"; onClick: () => void }[];
}) {
  const { t } = useTranslation();
  return (
    <div role="region" aria-label={t("assistantTab.review.bulkLabel")}
      className="sticky bottom-3 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-background/95 p-2.5 shadow-lg backdrop-blur">
      <span className="px-1 text-sm font-medium tabular-nums">{t("assistantTab.review.selected", { count })}</span>
      <div className="ml-auto flex flex-wrap gap-1.5">
        {actions.map((a) => {
          const Icon = ICONS[a.icon];
          return (
            <Button key={a.label} type="button" size="sm" variant={a.variant ?? "default"} className="h-9 gap-1" disabled={busy} onClick={a.onClick}>
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Icon className="h-3.5 w-3.5" />}{a.label}
            </Button>
          );
        })}
        <Button type="button" size="sm" variant="ghost" className="h-9" disabled={busy} onClick={onClear}>{t("assistantTab.review.clear")}</Button>
      </div>
    </div>
  );
}
