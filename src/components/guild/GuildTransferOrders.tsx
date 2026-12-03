import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { FileText, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { callFunction } from "@/lib/callFunction";
import { bicIsValid, formatIban, ibanIsValid, normalizeBic, normalizeIban } from "@/lib/sepaTransfer";
import { orderMoney, transfersKey } from "@/components/guild/MembershipTransfer";

interface Billing { name?: string; line1?: string; postal_code?: string; city?: string; country?: string; company_number?: string; reference?: string; email?: string }
interface Order { id: string; plan_code: string; seats_members: number; seats_tiers: number; amount_due_cents: number; currency: string; status: string; reference: string; invoice_number: string | null; received_at: string | null; created_at: string; billing: Billing | null }

/** Virements d'adhésion : coordonnées à transmettre, factures à émettre, virements à confirmer. Réservé aux admins. */
export function GuildTransferOrders({ guildId }: { guildId: string }) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const locale = i18n.language || "fr";
  const db = supabase as any; // tables ajoutées à l'étape 3, absentes des types générés
  const [instructions, setInstructions] = useState("");
  const [bank, setBank] = useState({ beneficiary: "", iban: "", bic: "" });
  const [saving, setSaving] = useState(false);
  const [numbers, setNumbers] = useState<Record<string, string>>({});
  const [pending, setPending] = useState<{ order: Order; action: "confirm" | "cancel" } | null>(null);
  const [busy, setBusy] = useState(false);

  const { data: settings } = useQuery({
    queryKey: ["guild-transfer-settings", guildId],
    queryFn: async (): Promise<{ instructions: string | null; beneficiary: string | null; iban: string | null; bic: string | null } | null> =>
      (await db.from("guild_transfer_settings").select("instructions, beneficiary, iban, bic").eq("guild_id", guildId).maybeSingle()).data,
  });
  useEffect(() => {
    if (!settings) return;
    setInstructions(settings.instructions ?? "");
    setBank({ beneficiary: settings.beneficiary ?? "", iban: settings.iban ? formatIban(settings.iban) : "", bic: settings.bic ?? "" });
  }, [settings]);
  const ibanWrong = !!bank.iban.trim() && !ibanIsValid(bank.iban);
  const bicWrong = !!bank.bic.trim() && !bicIsValid(bank.bic);
  // Le code QR a besoin des deux : un IBAN sans titulaire ne peut pas être payé depuis une app bancaire.
  const bankIncomplete = !!bank.iban.trim() !== !!bank.beneficiary.trim();

  const { data: orders = [], isLoading, isError, refetch } = useQuery({
    queryKey: transfersKey(guildId),
    queryFn: async (): Promise<Order[]> => {
      const { data, error } = await db.from("guild_seat_orders")
        .select("id, plan_code, seats_members, seats_tiers, amount_due_cents, currency, status, reference, invoice_number, received_at, created_at, billing")
        .eq("guild_id", guildId).eq("payment_method", "transfer").neq("status", "canceled").order("created_at", { ascending: false }).limit(200);
      if (error) throw error;
      // À traiter d'abord.
      return ((data ?? []) as Order[]).sort((a, b) => Number(b.status === "pending") - Number(a.status === "pending"));
    },
  });

  const fail = (code: string | null) => toast({ title: t("transferOrders.actionFailed"), description: t(`orderErrors.${code}`, { defaultValue: t("orderErrors.other") }), variant: "destructive" });

  const saveSettings = async () => {
    setSaving(true);
    const { error } = await db.from("guild_transfer_settings").upsert({
      guild_id: guildId,
      instructions: instructions.trim() || null,
      beneficiary: bank.beneficiary.trim().slice(0, 70) || null,
      iban: bank.iban.trim() ? normalizeIban(bank.iban) : null,
      bic: bank.bic.trim() ? normalizeBic(bank.bic) : null,
    }, { onConflict: "guild_id" });
    setSaving(false);
    toast(error ? { title: t("transferOrders.saveFailed"), description: error.message, variant: "destructive" } : { title: t("transferOrders.saved") });
  };

  const saveNumber = async (o: Order) => {
    const value = numbers[o.id];
    if (value === undefined || value.trim() === (o.invoice_number ?? "")) return;
    const { error } = await callFunction("guild-membership-transfer", { action: "invoice", order_id: o.id, invoice_number: value });
    if (error) fail(error.code);
    else toast({ title: t("transferOrders.numberSaved") });
    refetch();
  };

  const run = async () => {
    if (!pending) return;
    setBusy(true);
    const { error } = await callFunction("guild-membership-transfer", { action: pending.action, order_id: pending.order.id });
    setBusy(false);
    if (error) fail(error.code);
    else toast({ title: t(pending.action === "confirm" ? "transferOrders.confirmed" : "transferOrders.canceled") });
    setPending(null);
    refetch();
  };

  return (
    <section className="space-y-4 rounded-xl border border-border bg-card p-5">
      <div>
        <h3 className="flex items-center gap-2 font-semibold"><FileText className="h-4 w-4" /> {t("transferOrders.title")}</h3>
        <p className="mt-1 text-sm text-muted-foreground">{t("transferOrders.hint")}</p>
      </div>

      <div className="space-y-3">
        <div>
          <p className="text-sm font-medium">{t("transferOrders.bankTitle")}</p>
          <p className="text-xs text-muted-foreground">{t("transferOrders.bankHint")}</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-[2fr_3fr_1.4fr]">
          <div className="space-y-1">
            <Label htmlFor="transfer-beneficiary" className="text-xs">{t("transferOrders.beneficiary")}</Label>
            <Input id="transfer-beneficiary" maxLength={70} autoComplete="off" value={bank.beneficiary} onChange={(e) => setBank((b) => ({ ...b, beneficiary: e.target.value }))} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="transfer-iban" className="text-xs">IBAN</Label>
            <Input id="transfer-iban" className="font-mono uppercase" maxLength={42} autoComplete="off" spellCheck={false} aria-invalid={ibanWrong}
              value={bank.iban} onChange={(e) => setBank((b) => ({ ...b, iban: e.target.value }))} onBlur={() => !ibanWrong && bank.iban.trim() && setBank((b) => ({ ...b, iban: formatIban(b.iban) }))} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="transfer-bic" className="text-xs">{t("transferOrders.bic")}</Label>
            <Input id="transfer-bic" className="font-mono uppercase" maxLength={14} autoComplete="off" spellCheck={false} aria-invalid={bicWrong}
              value={bank.bic} onChange={(e) => setBank((b) => ({ ...b, bic: e.target.value }))} />
          </div>
        </div>
        {(ibanWrong || bicWrong || bankIncomplete) && (
          <p className="text-xs text-destructive" role="alert">
            {t(ibanWrong ? "transferOrders.ibanWrong" : bicWrong ? "transferOrders.bicWrong" : "transferOrders.bankIncomplete")}
          </p>
        )}
        <Label htmlFor="transfer-instructions" className="text-xs">{t("transferOrders.instructions")}</Label>
        <Textarea id="transfer-instructions" rows={3} maxLength={2000} value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder={t("transferOrders.instructionsPlaceholder")} />
        <Button size="sm" variant="outline" onClick={saveSettings} disabled={saving || ibanWrong || bicWrong || bankIncomplete}>{saving && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}{t("transferOrders.save")}</Button>
      </div>

      {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : isError ? (
        <p className="text-sm text-destructive">{t("transferOrders.loadFailed")}</p>
      ) : orders.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("transferOrders.empty")}</p>
      ) : (
        <ul className="divide-y divide-border">
          {orders.map((o) => {
            const b = o.billing ?? {};
            const waiting = o.status === "pending";
            return (
              <li key={o.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                <div className="min-w-[14rem] flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
                    {b.name ?? "—"}
                    <Badge variant={waiting ? "outline" : "default"}>{t(waiting ? "transferOrders.waiting" : "transferOrders.received")}</Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {[orderMoney(o.amount_due_cents, o.currency, locale), t("transferOrders.seats", { count: o.seats_members + o.seats_tiers }), o.reference,
                      o.received_at ? t("transferOrders.receivedOn", { date: new Date(o.received_at).toLocaleDateString(locale) })
                        : t("transferOrders.askedOn", { date: new Date(o.created_at).toLocaleDateString(locale) })].join(" · ")}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {[b.line1, [b.postal_code, b.city].filter(Boolean).join(" "), b.country, b.company_number, b.reference, b.email].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    aria-label={t("transferOrders.invoiceNumber")}
                    placeholder={t("transferOrders.invoiceNumber")}
                    className="h-9 w-40"
                    maxLength={60}
                    value={numbers[o.id] ?? o.invoice_number ?? ""}
                    onChange={(e) => setNumbers((n) => ({ ...n, [o.id]: e.target.value }))}
                    onBlur={() => saveNumber(o)}
                  />
                  {waiting && (
                    <>
                      <Button size="sm" onClick={() => setPending({ order: o, action: "confirm" })}>{t("transferOrders.confirm")}</Button>
                      {!o.received_at && <Button size="sm" variant="ghost" onClick={() => setPending({ order: o, action: "cancel" })}>{t("transferOrders.cancel")}</Button>}
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Dialog open={!!pending} onOpenChange={(v) => { if (!v && !busy) setPending(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{pending && t(pending.action === "confirm" ? "transferOrders.confirmTitle" : "transferOrders.cancelTitle")}</DialogTitle>
            <DialogDescription>
              {pending && t(pending.action === "confirm" ? "transferOrders.confirmText" : "transferOrders.cancelText", {
                name: pending.order.billing?.name ?? "", amount: orderMoney(pending.order.amount_due_cents, pending.order.currency, locale),
              })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setPending(null)}>{t("transferOrders.back")}</Button>
            <Button variant={pending?.action === "cancel" ? "destructive" : "default"} disabled={busy} onClick={run}>
              {busy && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}{pending && t(pending.action === "confirm" ? "transferOrders.confirm" : "transferOrders.cancelTitle")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
