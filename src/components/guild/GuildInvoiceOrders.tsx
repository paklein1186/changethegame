import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink, FileText, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { callFunction } from "@/lib/callFunction";
import { invoiceOrdersKey, orderMoney } from "@/components/guild/MembershipInvoice";

interface Order { id: string; plan_code: string; amount_cents: number; currency: string; status: "open" | "paid" | "canceled"; invoice_number: string | null; hosted_invoice_url: string | null; due_at: string | null; paid_at: string | null; billing: { name?: string; reference?: string }; places: number | null }

/** Factures d'adhésion : bas de facture et délai, puis suivi des virements (constater ou annuler). Réservé aux admins. */
export function GuildInvoiceOrders({ guildId }: { guildId: string }) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const locale = i18n.language || "fr";
  const db = supabase as any; // tables ajoutées à l'étape 3, absentes des types générés
  const [footer, setFooter] = useState("");
  const [dueDays, setDueDays] = useState("30");
  const [saving, setSaving] = useState(false);
  const [pending, setPending] = useState<{ order: Order; action: "mark_paid" | "cancel" } | null>(null);
  const [busy, setBusy] = useState(false);

  const { data: settings } = useQuery({
    queryKey: ["guild-invoice-settings", guildId],
    queryFn: async () => (await db.from("guild_invoice_settings").select("footer, due_days").eq("guild_id", guildId).maybeSingle()).data as { footer: string | null; due_days: number } | null,
  });
  useEffect(() => { if (settings) { setFooter(settings.footer ?? ""); setDueDays(String(settings.due_days)); } }, [settings]);

  const { data: orders = [], isLoading, refetch } = useQuery({
    queryKey: invoiceOrdersKey(guildId),
    queryFn: async (): Promise<Order[]> => {
      const { data, error } = await db.from("guild_invoice_orders").select("*").eq("guild_id", guildId).in("status", ["open", "paid"])
        .order("created_at", { ascending: false }).limit(100);
      if (error) throw error;
      // À traiter d'abord.
      return ((data ?? []) as Order[]).sort((a, b) => Number(b.status === "open") - Number(a.status === "open"));
    },
  });

  const saveSettings = async () => {
    const days = Number(dueDays);
    if (!Number.isInteger(days) || days < 1 || days > 120) { toast({ title: t("invoiceOrders.badDays"), variant: "destructive" }); return; }
    setSaving(true);
    const { error } = await db.from("guild_invoice_settings").upsert({ guild_id: guildId, footer: footer.trim() || null, due_days: days }, { onConflict: "guild_id" });
    setSaving(false);
    toast(error ? { title: t("invoiceOrders.saveFailed"), description: error.message, variant: "destructive" } : { title: t("invoiceOrders.saved") });
  };

  const run = async () => {
    if (!pending) return;
    setBusy(true);
    const { error } = await callFunction("guild-euro-invoice", { action: pending.action, order_id: pending.order.id });
    setBusy(false);
    if (error) toast({ title: t("invoiceOrders.actionFailed"), description: t(`membershipInvoice.errors.${error.code}`, { defaultValue: error.message ?? "" }), variant: "destructive" });
    else toast({ title: t(pending.action === "mark_paid" ? "invoiceOrders.paidDone" : "invoiceOrders.canceledDone") });
    setPending(null);
    refetch();
  };

  return (
    <section className="space-y-4 rounded-xl border border-border bg-card p-5">
      <div>
        <h3 className="flex items-center gap-2 font-semibold"><FileText className="h-4 w-4" /> {t("invoiceOrders.title")}</h3>
        <p className="mt-1 text-sm text-muted-foreground">{t("invoiceOrders.hint")}</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-[1fr_9rem]">
        <div className="space-y-1">
          <Label htmlFor="invoice-footer" className="text-xs">{t("invoiceOrders.footer")}</Label>
          <Textarea id="invoice-footer" rows={3} maxLength={2000} value={footer} onChange={(e) => setFooter(e.target.value)} placeholder={t("invoiceOrders.footerPlaceholder")} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="invoice-days" className="text-xs">{t("invoiceOrders.dueDays")}</Label>
          <Input id="invoice-days" type="number" min={1} max={120} value={dueDays} onChange={(e) => setDueDays(e.target.value)} />
        </div>
      </div>
      <Button size="sm" variant="outline" onClick={saveSettings} disabled={saving}>{saving && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}{t("invoiceOrders.save")}</Button>

      {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : orders.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("invoiceOrders.empty")}</p>
      ) : (
        <ul className="divide-y divide-border">
          {orders.map((o) => {
            const late = o.status === "open" && !!o.due_at && Date.parse(o.due_at) < Date.now();
            return (
              <li key={o.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-[14rem] flex-1 space-y-0.5">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                    {o.billing?.name ?? "—"}
                    <Badge variant={o.status === "paid" ? "default" : late ? "destructive" : "outline"}>{t(`invoiceOrders.states.${late ? "late" : o.status}`)}</Badge>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {[o.invoice_number, orderMoney(o.amount_cents, o.currency, locale), o.places ? t("invoiceOrders.places", { count: o.places }) : null,
                      o.status === "paid" && o.paid_at ? t("invoiceOrders.paidOn", { date: new Date(o.paid_at).toLocaleDateString(locale) })
                        : o.due_at ? t("invoiceOrders.dueOn", { date: new Date(o.due_at).toLocaleDateString(locale) }) : null,
                      o.billing?.reference].filter(Boolean).join(" · ")}
                  </p>
                  {o.hosted_invoice_url && (
                    <a href={o.hosted_invoice_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-primary underline underline-offset-2">{t("membershipInvoice.see")} <ExternalLink className="h-3 w-3" /></a>
                  )}
                </div>
                {o.status === "open" && (
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => setPending({ order: o, action: "mark_paid" })}>{t("invoiceOrders.markPaid")}</Button>
                    <Button size="sm" variant="ghost" onClick={() => setPending({ order: o, action: "cancel" })}>{t("invoiceOrders.cancel")}</Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <Dialog open={!!pending} onOpenChange={(v) => { if (!v && !busy) setPending(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{pending && t(pending.action === "mark_paid" ? "invoiceOrders.markTitle" : "invoiceOrders.cancelTitle")}</DialogTitle>
            <DialogDescription>
              {pending && t(pending.action === "mark_paid" ? "invoiceOrders.markText" : "invoiceOrders.cancelText", {
                name: pending.order.billing?.name ?? "", amount: orderMoney(pending.order.amount_cents, pending.order.currency, locale), interpolation: { escapeValue: false },
              })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setPending(null)}>{t("invoiceOrders.back")}</Button>
            <Button variant={pending?.action === "cancel" ? "destructive" : "default"} disabled={busy} onClick={run}>
              {busy && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}{pending && t(pending.action === "mark_paid" ? "invoiceOrders.markPaid" : "invoiceOrders.cancelTitle")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
