import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { enUS, fr } from "date-fns/locale";
import { AlertTriangle, ArrowDownToLine, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { callFunction } from "@/lib/callFunction";
import {
  adminWithdrawalErrorKey,
  decideWithdrawal,
  manualNoteOk,
  markWithdrawal,
  normalizeWithdrawal,
  payoutWithdrawal,
  splitWithdrawals,
  transferIdOk,
  withdrawalActions,
  withdrawalBlockedReason,
  type AdminCoinWithdrawal,
} from "@/lib/coinWithdrawalAdmin";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";

const ADMIN_WITHDRAWALS_KEY = ["admin-coin-withdrawals"];

/** admin_coin_withdrawals, decide_coin_withdrawal et mark_coin_withdrawal_* ne sont pas encore dans les types générés. */
type Rpc = { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message?: string } | null }> };
const db = supabase as unknown as Rpc;

const STATUS_VARIANT: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  pending: "default",
  approved: "default",
  processing: "destructive",
  completed: "secondary",
  rejected: "outline",
  failed: "outline",
};

type Pending = { action: "approve" | "payout" | "reject" | "mark_paid" | "mark_failed"; row: AdminCoinWithdrawal } | null;

/**
 * Admin › Paiements › Retraits : les demandes de retrait de Coins en euros. Approuver lance aussitôt le virement
 * (process-gameb-withdrawal) ; refuser rend les Coins, avec un motif facultatif transmis à la personne. Personne ne
 * décide de sa propre demande. Une demande au virement incertain se clôt à la main par un·e superadmin, après
 * vérification dans Stripe, avec une note. La base décide de tout (decide_coin_withdrawal, mark_coin_withdrawal_*,
 * montant relu par le serveur) ; aucun identifiant Stripe n'arrive à l'écran.
 */
export default function AdminCoinWithdrawals() {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const locale = i18n.language.startsWith("fr") ? fr : enUS;
  const [pending, setPending] = useState<Pending>(null);
  const [note, setNote] = useState("");
  const [transferId, setTransferId] = useState("");
  const [busy, setBusy] = useState(false);

  const { data: rows = [], isLoading, isError } = useQuery({
    queryKey: ADMIN_WITHDRAWALS_KEY,
    queryFn: async () => {
      const { data, error } = await db.rpc("admin_coin_withdrawals", { p_limit: 200 });
      if (error) throw error;
      return ((data ?? []) as Record<string, unknown>[]).map(normalizeWithdrawal);
    },
    staleTime: 30_000,
  });
  const { open, history } = splitWithdrawals(rows);

  const eur = (amount: number, currency = "EUR") =>
    new Intl.NumberFormat(i18n.language, { style: "currency", currency }).format(amount);
  const coins = (amount: number) => new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 }).format(amount);
  const date = (iso: string | null) => (iso ? format(new Date(iso), "d MMM yyyy, HH:mm", { locale }) : "—");
  const errorText = (message: string) => {
    const key = adminWithdrawalErrorKey(message);
    return key ? t(key) : message || t("uiAdminCoinWithdrawals.error.unknown");
  };

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ADMIN_WITHDRAWALS_KEY });
    qc.invalidateQueries({ queryKey: ["platform-pending-actions"] });
  };

  const close = () => { if (!busy) { setPending(null); setNote(""); setTransferId(""); } };
  const isMark = pending?.action === "mark_paid" || pending?.action === "mark_failed";
  const confirmDisabled = busy || (isMark && (!manualNoteOk(note) || (pending?.action === "mark_paid" && !transferIdOk(transferId))));

  const payout = async (row: AdminCoinWithdrawal) => {
    const paid = await payoutWithdrawal(callFunction, row.id);
    if (paid.ok) toast.success(t("uiAdminCoinWithdrawals.paid", { name: row.user_name, amount: eur(row.amount_fiat, row.currency) }));
    else toast.error(t("uiAdminCoinWithdrawals.payoutFailed", { reason: errorText(paid.message ?? "") }));
  };

  const confirm = async () => {
    if (!pending) return;
    const { action, row } = pending;
    setBusy(true);
    try {
      if (action === "payout") {
        await payout(row);
      } else if (action === "mark_paid" || action === "mark_failed") {
        const marked = await markWithdrawal(db, row.id, action === "mark_paid" ? "paid" : "failed", note, action === "mark_paid" ? transferId : null);
        if (!marked.ok) toast.error(t("uiAdminCoinWithdrawals.decisionFailed", { reason: errorText(marked.message ?? "") }));
        else toast.success(t(action === "mark_paid" ? "uiAdminCoinWithdrawals.markedPaid" : "uiAdminCoinWithdrawals.markedFailed", { name: row.user_name }));
      } else {
        const decided = await decideWithdrawal(db, row.id, action === "approve", action === "reject" ? note : null);
        if (!decided.ok) {
          toast.error(t("uiAdminCoinWithdrawals.decisionFailed", { reason: errorText(decided.message ?? "") }));
        } else if (action === "reject") {
          toast.success(t("uiAdminCoinWithdrawals.rejected", { name: row.user_name }));
        } else {
          toast.success(t("uiAdminCoinWithdrawals.approved", { name: row.user_name }));
          await payout(row);
        }
      }
    } finally {
      setBusy(false);
      setPending(null);
      setNote("");
      setTransferId("");
      refresh();
    }
  };

  const statusBadge = (row: AdminCoinWithdrawal) => (
    <Badge variant={STATUS_VARIANT[row.status] ?? "outline"} className="whitespace-nowrap text-[11px]">
      {t(`uiAdminCoinWithdrawals.status.${row.status}`, { defaultValue: row.status })}
    </Badge>
  );

  const amountCell = (row: AdminCoinWithdrawal) => (
    <TableCell className="whitespace-nowrap tabular-nums">
      <div className="font-medium">{eur(row.amount_fiat, row.currency)}</div>
      <div className="text-xs text-muted-foreground">
        {t("uiAdminCoinWithdrawals.coinsAmount", { amount: coins(row.amount_tokens) })}
        {!row.reserved && row.current_rate
          ? ` · ${t("uiAdminCoinWithdrawals.atCurrentRate", { amount: eur(Math.round(row.amount_tokens * row.current_rate * 100) / 100) })}`
          : row.amount_tokens > 0 ? ` · ${t("uiAdminCoinWithdrawals.rate", { rate: coins(row.amount_fiat / row.amount_tokens) })}` : ""}
      </div>
    </TableCell>
  );

  const personCell = (row: AdminCoinWithdrawal) => (
    <TableCell>
      <Link to={`/users/${row.user_id}`} className="font-medium text-primary hover:underline">{row.user_name}</Link>
    </TableCell>
  );

  const actionsFor = (row: AdminCoinWithdrawal) => {
    const actions = withdrawalActions(row);
    const blocked = withdrawalBlockedReason(row);
    if (row.status === "processing") {
      return (
        <div className="flex flex-col items-end gap-1.5">
          <p className="max-w-xs text-xs text-destructive">{t("uiAdminCoinWithdrawals.processingHint", { id: row.id })}</p>
          {actions.includes("mark_paid") ? (
            <div className="flex flex-wrap justify-end gap-1.5">
              <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => setPending({ action: "mark_failed", row })}>
                {t("uiAdminCoinWithdrawals.markFailed")}
              </Button>
              <Button size="sm" className="h-7 px-2 text-xs" onClick={() => setPending({ action: "mark_paid", row })}>
                {t("uiAdminCoinWithdrawals.markPaid")}
              </Button>
            </div>
          ) : (
            <p className="max-w-xs text-xs text-muted-foreground">
              {t(row.own_request ? "uiAdminCoinWithdrawals.ownRequest" : "uiAdminCoinWithdrawals.superadminOnly")}
            </p>
          )}
        </div>
      );
    }
    return (
      <div className="flex flex-wrap justify-end gap-1.5">
        {blocked && <span className="self-center text-xs text-muted-foreground">{t(blocked)}</span>}
        {!row.reserved && row.status === "pending" && (
          <span className="self-center text-xs text-muted-foreground">{t("uiAdminCoinWithdrawals.legacy")}</span>
        )}
        {actions.includes("reject") && (
          <Button size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={!!blocked} title={blocked ? t(blocked) : undefined}
            onClick={() => setPending({ action: "reject", row })}>
            {t("uiAdminCoinWithdrawals.reject")}
          </Button>
        )}
        {actions.includes("approve") && (
          <Button size="sm" className="h-7 px-2 text-xs" disabled={!!blocked || !row.connect_ready}
            title={blocked ? t(blocked) : row.connect_ready ? undefined : t("uiAdminCoinWithdrawals.connectMissing")}
            onClick={() => setPending({ action: "approve", row })}>
            {t("uiAdminCoinWithdrawals.approve")}
          </Button>
        )}
        {actions.includes("payout") && (
          <Button size="sm" className="h-7 px-2 text-xs" onClick={() => setPending({ action: "payout", row })}>
            {t("uiAdminCoinWithdrawals.payout")}
          </Button>
        )}
      </div>
    );
  };

  const connectCell = (row: AdminCoinWithdrawal) => (
    <TableCell className="whitespace-nowrap text-xs">
      {row.connect_ready
        ? <span className="text-primary">{t("uiAdminCoinWithdrawals.connectReady")}</span>
        : <span className="text-destructive">{t("uiAdminCoinWithdrawals.connectMissing")}</span>}
    </TableCell>
  );

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h2 className="flex items-center gap-2 font-display text-2xl font-bold">
          <ArrowDownToLine className="h-6 w-6 text-primary" /> {t("uiAdminCoinWithdrawals.title")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("uiAdminCoinWithdrawals.intro")}</p>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      ) : isError ? (
        <p className="flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
          <AlertTriangle className="h-4 w-4 shrink-0" />{t("uiAdminCoinWithdrawals.loadFailed")}
        </p>
      ) : (
        <>
          <section className="space-y-2" aria-labelledby="withdrawals-open">
            <h3 id="withdrawals-open" className="text-sm font-semibold">
              {t("uiAdminCoinWithdrawals.openTitle")} <span className="font-normal tabular-nums text-muted-foreground">{open.length}</span>
            </h3>
            {open.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">{t("uiAdminCoinWithdrawals.noneOpen")}</p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("uiAdminCoinWithdrawals.colPerson")}</TableHead>
                      <TableHead>{t("uiAdminCoinWithdrawals.colAmount")}</TableHead>
                      <TableHead>{t("uiAdminCoinWithdrawals.colRequested")}</TableHead>
                      <TableHead>{t("uiAdminCoinWithdrawals.colConnect")}</TableHead>
                      <TableHead>{t("uiAdminCoinWithdrawals.colStatus")}</TableHead>
                      <TableHead className="text-right">{t("uiAdminCoinWithdrawals.colActions")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {open.map((row) => (
                      <TableRow key={row.id} data-testid={`withdrawal-${row.id}`}>
                        {personCell(row)}
                        {amountCell(row)}
                        <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{date(row.created_at)}</TableCell>
                        {connectCell(row)}
                        <TableCell>{statusBadge(row)}</TableCell>
                        <TableCell className="text-right">{actionsFor(row)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </section>

          <section className="space-y-2" aria-labelledby="withdrawals-history">
            <h3 id="withdrawals-history" className="text-sm font-semibold">{t("uiAdminCoinWithdrawals.historyTitle")}</h3>
            {history.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">{t("uiAdminCoinWithdrawals.noneHistory")}</p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("uiAdminCoinWithdrawals.colPerson")}</TableHead>
                      <TableHead>{t("uiAdminCoinWithdrawals.colAmount")}</TableHead>
                      <TableHead>{t("uiAdminCoinWithdrawals.colRequested")}</TableHead>
                      <TableHead>{t("uiAdminCoinWithdrawals.colStatus")}</TableHead>
                      <TableHead>{t("uiAdminCoinWithdrawals.colDecision")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {history.map((row) => (
                      <TableRow key={row.id} data-testid={`withdrawal-${row.id}`}>
                        {personCell(row)}
                        {amountCell(row)}
                        <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{date(row.created_at)}</TableCell>
                        <TableCell>{statusBadge(row)}</TableCell>
                        <TableCell className="max-w-sm text-xs text-muted-foreground">
                          {[row.reviewer_name && t("uiAdminCoinWithdrawals.decidedBy", { name: row.reviewer_name, date: date(row.reviewed_at) }),
                            row.status === "completed" && t("uiAdminCoinWithdrawals.paidOn", { date: date(row.completed_at) }),
                            row.manually_resolved && t("uiAdminCoinWithdrawals.manuallyResolved"),
                            row.admin_note].filter(Boolean).join(" · ") || "—"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </section>
        </>
      )}

      <Dialog open={pending !== null} onOpenChange={(o) => { if (!o) close(); }}>
        <DialogContent>
          {pending && (
            <>
              <DialogHeader>
                <DialogTitle>
                  {t(`uiAdminCoinWithdrawals.confirm.${pending.action}Title`, {
                    name: pending.row.user_name, amount: eur(pending.row.amount_fiat, pending.row.currency),
                  })}
                </DialogTitle>
                <DialogDescription>
                  {t(`uiAdminCoinWithdrawals.confirm.${pending.action}Body`, { coins: coins(pending.row.amount_tokens) })}
                </DialogDescription>
              </DialogHeader>
              {pending.action === "reject" && (
                <div className="space-y-1.5">
                  <Label htmlFor="withdrawal-note">{t("uiAdminCoinWithdrawals.noteLabel")}</Label>
                  <Textarea id="withdrawal-note" value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)}
                    placeholder={t("uiAdminCoinWithdrawals.notePlaceholder")} />
                </div>
              )}
              {(pending.action === "mark_paid" || pending.action === "mark_failed") && (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="withdrawal-check-note">{t("uiAdminCoinWithdrawals.checkNoteLabel")}</Label>
                    <Textarea id="withdrawal-check-note" value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)}
                      placeholder={t("uiAdminCoinWithdrawals.checkNotePlaceholder")} />
                    <p className="text-xs text-muted-foreground">{t("uiAdminCoinWithdrawals.checkNoteHint")}</p>
                  </div>
                  {pending.action === "mark_paid" && (
                    <div className="space-y-1.5">
                      <Label htmlFor="withdrawal-transfer">{t("uiAdminCoinWithdrawals.transferLabel")}</Label>
                      <Input id="withdrawal-transfer" value={transferId} maxLength={255} autoComplete="off"
                        onChange={(e) => setTransferId(e.target.value)} aria-invalid={!transferIdOk(transferId)} />
                      <p className="text-xs text-muted-foreground">{t("uiAdminCoinWithdrawals.transferHint")}</p>
                    </div>
                  )}
                </div>
              )}
              <DialogFooter>
                <Button variant="outline" onClick={close} disabled={busy}>{t("uiAdminCoinWithdrawals.cancel")}</Button>
                <Button variant={pending.action === "reject" || pending.action === "mark_failed" ? "destructive" : "default"} onClick={confirm} disabled={confirmDisabled}>
                  {busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
                  {t(`uiAdminCoinWithdrawals.confirm.${pending.action}Button`)}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
