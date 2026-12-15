import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { enUS, fr } from "date-fns/locale";
import { Hourglass, Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  decideEscrowRemainder,
  escrowErrorText,
  fetchRemainderState,
  remainderDaysLeft,
  remainderOpen,
  remainderRecipientsPayload,
  remainderSummaryLines,
  splitEqually,
} from "@/lib/questEscrow";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

export const ESCROW_REMAINDER_ANCHOR = "escrow-remainder";

type Choice = "return" | "distribute";

/**
 * Reste du séquestre en crédits d'une quête close (décision de PA du 2026-12-15) : ses responsables ont 30 jours pour
 * le distribuer aux contributeur·ices (ce qui n'est pas distribué est rendu au prorata) ou le rendre aux financeurs et
 * au budget du créateur. Sans choix, la base le rend d'elle-même à l'échéance. La base décide de tout
 * (quest_escrow_remainder, decide_quest_escrow_remainder) : l'écran n'envoie que des montants entiers par personne.
 */
export function QuestEscrowRemainderCard({ questId }: { questId: string }) {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const location = useLocation();
  const ref = useRef<HTMLDivElement>(null);
  const locale = i18n.language.startsWith("fr") ? fr : enUS;
  const [choice, setChoice] = useState<Choice | null>(null);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [requestId, setRequestId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const queryKey = ["quest-escrow-remainder", questId];
  const { data: state } = useQuery({
    queryKey,
    queryFn: async () => {
      const { data, error } = await fetchRemainderState(questId);
      if (error !== null) throw new Error(error);
      return data;
    },
    staleTime: 60_000,
    retry: false,
  });

  const open = !!state && remainderOpen(state);
  useEffect(() => {
    if (open && location.hash === `#${ESCROW_REMAINDER_ANCHOR}`) ref.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [open, location.hash]);

  const payload = useMemo(() => remainderRecipientsPayload(amounts), [amounts]);
  if (!state || !open) return null;

  const daysLeft = remainderDaysLeft(state.deadline);
  const deadline = state.deadline ? format(new Date(state.deadline), "d MMMM yyyy", { locale }) : "—";
  const tooMuch = payload.total > state.escrow_credits;
  const distributeDisabled = busy || payload.invalid || payload.total === 0 || tooMuch;

  const start = (c: Choice) => {
    setChoice(c);
    setRequestId(crypto.randomUUID());
    setAmounts({});
  };
  const close = () => { if (!busy) setChoice(null); };

  const submit = async () => {
    if (!choice || !requestId) return;
    setBusy(true);
    try {
      const { data, error } = await decideEscrowRemainder({ questId, choice, recipients: payload.recipients, requestId });
      if (error !== null) {
        toast.error(t("questEscrow.remainder.failed"), { description: escrowErrorText(t, error) });
        return;
      }
      toast.success(t(choice === "distribute" ? "questEscrow.remainder.distributedTitle" : "questEscrow.remainder.returnedTitle"), {
        description: remainderSummaryLines(data).map((line) => t(line.key, line.params)).join(" "),
      });
      setChoice(null);
      qc.invalidateQueries({ queryKey });
      qc.invalidateQueries({ queryKey: ["quest", questId] });
      qc.invalidateQueries({ queryKey: ["home-pending-actions"] });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div ref={ref} id={ESCROW_REMAINDER_ANCHOR} className="mb-6 space-y-3 rounded-xl border border-primary/30 bg-primary/5 p-5">
      <div className="flex items-start gap-3">
        <Hourglass className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
        <div className="space-y-1">
          <h3 className="font-display font-bold">{t("questEscrow.remainder.title", { credits: state.escrow_credits })}</h3>
          <p className="text-sm text-muted-foreground">{t("questEscrow.remainder.body", { date: deadline, count: daysLeft })}</p>
          {state.unbacked > 0 && (
            <p className="text-xs text-muted-foreground">{t("questEscrow.remainder.unbacked", { credits: state.unbacked })}</p>
          )}
          {(state.coins_escrow > 0 || state.ctg_escrow > 0) && (
            <p className="text-xs text-muted-foreground">
              {t("questEscrow.remainder.otherCurrencies", { coins: state.coins_escrow, ctg: state.ctg_escrow })}
            </p>
          )}
        </div>
      </div>
      {state.can_decide ? (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => start("distribute")} disabled={state.recipients.length === 0}
            title={state.recipients.length === 0 ? t("questEscrow.remainder.noRecipients") : undefined}>
            {t("questEscrow.remainder.distribute")}
          </Button>
          <Button size="sm" variant="outline" onClick={() => start("return")}>{t("questEscrow.remainder.return")}</Button>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">{t("questEscrow.remainder.readOnly")}</p>
      )}

      <Dialog open={choice !== null} onOpenChange={(o) => { if (!o) close(); }}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          {choice === "return" && (
            <DialogHeader>
              <DialogTitle>{t("questEscrow.remainder.returnTitle")}</DialogTitle>
              <DialogDescription>{t("questEscrow.remainder.returnBody", { credits: state.backed })}</DialogDescription>
            </DialogHeader>
          )}
          {choice === "distribute" && (
            <>
              <DialogHeader>
                <DialogTitle>{t("questEscrow.remainder.distributeTitle")}</DialogTitle>
                <DialogDescription>{t("questEscrow.remainder.distributeBody", { credits: state.escrow_credits })}</DialogDescription>
              </DialogHeader>
              <div className="flex justify-end">
                <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => {
                  const split = splitEqually(state.escrow_credits, state.recipients.map((r) => r.user_id));
                  setAmounts(Object.fromEntries(Object.entries(split).map(([k, v]) => [k, String(v)])));
                }}>
                  {t("questEscrow.remainder.splitEqually")}
                </Button>
              </div>
              <ul className="space-y-2">
                {state.recipients.map((r) => (
                  <li key={r.user_id} className="flex items-center gap-3">
                    <Avatar className="h-7 w-7">
                      {r.avatar_url && <AvatarImage src={r.avatar_url} alt="" />}
                      <AvatarFallback className="text-[10px]">{r.name.slice(0, 2).toUpperCase()}</AvatarFallback>
                    </Avatar>
                    <span className="flex-1 truncate text-sm">{r.name}</span>
                    <Input className="h-8 w-24 text-right tabular-nums" inputMode="numeric" aria-label={t("questEscrow.remainder.amountFor", { name: r.name })}
                      value={amounts[r.user_id] ?? ""} onChange={(e) => setAmounts((a) => ({ ...a, [r.user_id]: e.target.value }))} />
                  </li>
                ))}
              </ul>
              <p className={`text-xs ${tooMuch || payload.invalid ? "text-destructive" : "text-muted-foreground"}`}>
                {payload.invalid
                  ? t("questEscrow.remainder.wholeCredits")
                  : t("questEscrow.remainder.totals", { total: payload.total, escrow: state.escrow_credits, rest: Math.max(state.escrow_credits - payload.total, 0) })}
              </p>
            </>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={close} disabled={busy}>{t("questEscrow.remainder.cancel")}</Button>
            <Button onClick={submit} disabled={choice === "distribute" ? distributeDisabled : busy}>
              {busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
              {t(choice === "distribute" ? "questEscrow.remainder.distributeConfirm" : "questEscrow.remainder.returnConfirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
