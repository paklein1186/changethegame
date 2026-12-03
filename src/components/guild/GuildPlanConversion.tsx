import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";

interface Line { name: string | null; from: string; to: string; until: string | null; renewal: "stopped" | "unchanged"; result: "preview" | "converted" | "stripe_error" | "error" }
interface Report { lines: Line[]; codes: number; past_due: number }

/** Conversion des adhésions en cours vers les packs : toujours un aperçu nominatif d'abord, puis une confirmation. */
export function GuildPlanConversion({ guildId, labels, disabled }: { guildId: string; labels: Record<string, string>; disabled: boolean }) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [report, setReport] = useState<Report | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const run = async (apply: boolean) => {
    setBusy(true);
    const { data, error } = await supabase.functions.invoke("guild-plan-conversion", { body: { guild_id: guildId, apply } });
    setBusy(false);
    if (error || !data || data.error) {
      toast({ title: t("planConversion.failed"), description: data?.error, variant: "destructive" });
      return;
    }
    setReport(data as Report);
    setDone(apply);
    if (apply) qc.invalidateQueries({ queryKey: ["user-guild-plans", guildId] });
  };

  const name = (code: string) => labels[code] ?? code;
  const ready = report?.lines.filter((l) => l.result === "preview").length ?? 0;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 p-3">
      <p className="min-w-0 flex-1 text-xs text-muted-foreground">{disabled ? t("planConversion.saveFirst") : t("planConversion.hint")}</p>
      <Button variant="outline" size="sm" onClick={() => run(false)} disabled={disabled || busy}>
        {busy && !report && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}{t("planConversion.preview")}
      </Button>
      <Dialog open={!!report} onOpenChange={(open) => { if (!open && !busy) setReport(null); }}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{t(done ? "planConversion.doneTitle" : "planConversion.title")}</DialogTitle>
            <DialogDescription>{t(done ? "planConversion.doneText" : "planConversion.text")}</DialogDescription>
          </DialogHeader>
          {report && (
            <div className="space-y-3 text-sm">
              {report.lines.length === 0 && <p>{t("planConversion.none")}</p>}
              <ul className="divide-y divide-border">
                {report.lines.map((l, i) => (
                  <li key={i} className="space-y-0.5 py-2">
                    <p className="font-medium">{l.name ?? t("planConversion.noName")}</p>
                    <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      {name(l.from)} <ArrowRight className="h-3 w-3" /> {name(l.to)}
                      {l.until && <span>· {t("planConversion.until", { date: new Date(l.until).toLocaleDateString(i18n.language || "fr") })}</span>}
                      {l.renewal === "stopped" && <span>· {t("planConversion.stopped")}</span>}
                    </p>
                    {(l.result === "stripe_error" || l.result === "error") && <p className="text-xs text-destructive">{t(`planConversion.${l.result}`)}</p>}
                    {l.result === "converted" && <p className="text-xs text-primary">{t("planConversion.converted")}</p>}
                  </li>
                ))}
              </ul>
              {report.past_due > 0 && <p className="text-xs text-muted-foreground">{t("planConversion.pastDue", { count: report.past_due })}</p>}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setReport(null)} disabled={busy}>{t(done ? "planConversion.close" : "planConversion.cancel")}</Button>
            {!done && (ready > 0 || report?.lines.length === 0) && (
              <Button onClick={() => run(true)} disabled={busy}>
                {busy && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}
                {ready > 0 ? t("planConversion.apply", { count: ready }) : t("planConversion.applyCodes")}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
