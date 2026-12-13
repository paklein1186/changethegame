import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { confirmMyUseCases, fetchMyUseCases, RECOGNIZED_SCORE, type UseCaseCode } from "@/lib/useCases";
import { daysLeft, fetchMySignals, forgetMySignals, signalLabel } from "@/lib/profileSignals";

/**
 * Réglages › Visibilité : ce que changethegame suppose de mon usage, ce que mon assistant a transmis, et de quoi
 * confirmer un ou deux cas ou tout effacer. Seule la personne voit cette section.
 */
export function MyUseCaseSignals() {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const currentUser = useCurrentUser();
  const [busy, setBusy] = useState(false);

  const { data: cases = [] } = useQuery({ queryKey: ["my-use-cases"], queryFn: fetchMyUseCases, enabled: !!currentUser.id });
  const { data: signals = [] } = useQuery({ queryKey: ["my-profile-signals"], queryFn: fetchMySignals, enabled: !!currentUser.id });

  const confirmed = cases.filter((c) => c.confirmed).map((c) => c.use_case);
  const shown = cases.filter((c) => c.confirmed || c.score >= RECOGNIZED_SCORE).slice(0, 4);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["my-use-cases"] });
    qc.invalidateQueries({ queryKey: ["my-profile-signals"] });
  };

  const toggle = async (code: UseCaseCode) => {
    const next = confirmed.includes(code) ? confirmed.filter((c) => c !== code) : [...confirmed, code];
    if (next.length > 2) {
      toast({ title: t("profileSignals.atMostTwo"), variant: "destructive" });
      return;
    }
    setBusy(true);
    try {
      await confirmMyUseCases(next);
      refresh();
    } catch (e) {
      toast({ title: t("profileSignals.error"), description: (e as Error).message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const forget = async (ids?: string[]) => {
    if (!currentUser.id) return;
    setBusy(true);
    try {
      const n = await forgetMySignals(currentUser.id, ids);
      toast({ title: t("profileSignals.forgotten", { count: n }) });
      refresh();
    } catch (e) {
      toast({ title: t("profileSignals.error"), description: (e as Error).message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground max-w-prose">{t("profileSignals.intro")}</p>

      <div className="space-y-2">
        <h4 className="text-sm font-semibold">{t("profileSignals.casesTitle")}</h4>
        {shown.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("profileSignals.noCase")}</p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {shown.map((c) => (
              <li key={c.use_case}>
                <Button
                  type="button"
                  size="sm"
                  variant={c.confirmed ? "default" : "outline"}
                  disabled={busy}
                  aria-pressed={c.confirmed}
                  onClick={() => toggle(c.use_case)}
                >
                  {c.confirmed && <Check className="h-4 w-4 mr-1" />}
                  {t(`useCases.cases.${c.use_case}`)}
                </Button>
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-muted-foreground">{t("profileSignals.casesHelp")}</p>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-sm font-semibold">{t("profileSignals.signalsTitle", { count: signals.length })}</h4>
          {signals.length > 0 && (
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => forget()}>
              <Trash2 className="h-4 w-4 mr-1" /> {t("profileSignals.forgetAll")}
            </Button>
          )}
        </div>
        {signals.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("profileSignals.noSignal")}</p>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {signals.map((s) => {
              const days = daysLeft(s);
              return (
                <li key={s.id} className="flex items-start justify-between gap-3 px-3 py-2">
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-sm font-medium">{signalLabel(s, i18n.language)}</p>
                    <p className="text-sm break-words">{s.value}</p>
                    <p className="text-xs text-muted-foreground">
                      {t(`profileSignals.sources.${s.source}`, { defaultValue: s.source })}
                      {s.evidence ? ` · ${s.evidence}` : ""}
                      {" · "}
                      {days === null ? t("profileSignals.kept") : t("profileSignals.expiresIn", { count: days })}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {s.type && <Badge variant="secondary">{t(`useCases.cases.${s.type.use_case}`)}</Badge>}
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      disabled={busy}
                      aria-label={t("profileSignals.forgetOne")}
                      onClick={() => forget([s.id])}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
