import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, FileText, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { callFunction } from "@/lib/callFunction";

export const invoiceOrdersKey = (guildId: string, userId?: string) => ["guild-invoice-orders", guildId, userId ?? "admin"];

interface OpenOrder { id: string; plan_code: string; amount_cents: number; currency: string; invoice_number: string | null; hosted_invoice_url: string | null; due_at: string | null }

export const orderMoney = (cents: number, currency: string, locale: string) =>
  (cents / 100).toLocaleString(locale, { style: "currency", currency: currency.toUpperCase(), maximumFractionDigits: 2 });

const FIELDS = [
  { key: "name", required: true, wide: true, auto: "organization" },
  { key: "line1", required: true, wide: true, auto: "street-address" },
  { key: "postal_code", required: true, wide: false, auto: "postal-code" },
  { key: "city", required: true, wide: false, auto: "address-level2" },
  { key: "country", required: true, wide: false, auto: "country" },
  { key: "company_number", required: false, wide: false, auto: "off" },
  { key: "reference", required: false, wide: true, auto: "off" },
] as const;

/** Bouton « Payer sur facture » et formulaire de facturation. `order` : mêmes champs que le paiement par carte. */
export function MembershipInvoiceButton({ guildId, userId, email, order, total, disabled }: {
  guildId: string;
  userId: string;
  email: string;
  order: Record<string, unknown>;
  total: string;
  disabled: boolean;
}) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [billing, setBilling] = useState<Record<string, string>>({ country: "BE" });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const { data, error } = await callFunction<{ number: string | null }>("guild-euro-invoice", { action: "create", ...order, billing });
    setBusy(false);
    if (error) {
      toast({ title: t("membershipInvoice.failed"), description: t(`solidarityCodes.errors.${error.code}`, { defaultValue: t(`membershipInvoice.errors.${error.code}`, { defaultValue: error.message ?? "" }) }), variant: "destructive" });
      return;
    }
    setOpen(false);
    toast({ title: t("membershipInvoice.created", { number: data.number ?? "" }), description: t("membershipInvoice.createdHint") });
    qc.invalidateQueries({ queryKey: invoiceOrdersKey(guildId, userId) });
  };

  return (
    <>
      <Button size="sm" variant="outline" className="w-full gap-1.5" disabled={disabled} onClick={() => setOpen(true)}>
        <FileText className="h-3.5 w-3.5" /> {t("membershipInvoice.button")}
      </Button>
      <Dialog open={open} onOpenChange={(v) => !busy && setOpen(v)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("membershipInvoice.title", { total })}</DialogTitle>
            <DialogDescription>{t("membershipInvoice.text", { email })}</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              {FIELDS.map((f) => (
                <div key={f.key} className={f.wide ? "col-span-2 space-y-1" : "space-y-1"}>
                  <Label htmlFor={`billing-${f.key}`} className="text-xs">{t(`membershipInvoice.fields.${f.key}`)}</Label>
                  <Input
                    id={`billing-${f.key}`}
                    value={billing[f.key] ?? ""}
                    required={f.required}
                    autoComplete={f.auto}
                    {...(f.key === "country" ? { maxLength: 2, minLength: 2, className: "uppercase" } : { maxLength: 150 })}
                    onChange={(e) => setBilling((b) => ({ ...b, [f.key]: e.target.value }))}
                  />
                </div>
              ))}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(false)}>{t("membershipInvoice.back")}</Button>
              <Button type="submit" disabled={busy}>{busy && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}{t("membershipInvoice.submit")}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Factures de la personne qui attendent un paiement. */
export function MyOpenInvoices({ guildId, userId, labels }: { guildId: string; userId: string; labels: Record<string, string> }) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);
  const { data: orders = [], refetch } = useQuery({
    queryKey: invoiceOrdersKey(guildId, userId),
    queryFn: async (): Promise<OpenOrder[]> => {
      const { data } = await supabase.from("guild_invoice_orders" as any)
        .select("id, plan_code, amount_cents, currency, invoice_number, hosted_invoice_url, due_at")
        .eq("guild_id", guildId).eq("user_id", userId).eq("status", "open").order("created_at");
      return (data as unknown as OpenOrder[] | null) ?? [];
    },
  });
  if (!orders.length) return null;
  const locale = i18n.language || "fr";

  const cancel = async (id: string) => {
    if (!window.confirm(t("membershipInvoice.cancelConfirm"))) return;
    setBusyId(id);
    const { error } = await callFunction("guild-euro-invoice", { action: "cancel", order_id: id });
    setBusyId(null);
    if (error) toast({ title: t("membershipInvoice.cancelFailed"), description: t(`membershipInvoice.errors.${error.code}`, { defaultValue: error.message ?? "" }), variant: "destructive" });
    refetch();
  };

  return (
    <ul className="space-y-2" aria-label={t("membershipInvoice.pending")}>
      {orders.map((o) => (
        <li key={o.id} className="space-y-1.5 rounded-md border border-border bg-muted/30 p-2.5 text-sm">
          <p className="font-medium">{t("membershipInvoice.pendingLine", { number: o.invoice_number ?? "", plan: labels[o.plan_code] ?? o.plan_code, amount: orderMoney(o.amount_cents, o.currency, locale) })}</p>
          <p className="text-xs text-muted-foreground">{t("membershipInvoice.pendingHint")}{o.due_at && ` ${t("membershipInvoice.due", { date: new Date(o.due_at).toLocaleDateString(locale) })}`}</p>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            {o.hosted_invoice_url && (
              <a href={o.hosted_invoice_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary underline underline-offset-2">
                {t("membershipInvoice.see")} <ExternalLink className="h-3 w-3" />
              </a>
            )}
            <button type="button" className="text-muted-foreground underline underline-offset-2" disabled={busyId === o.id} onClick={() => cancel(o.id)}>{t("membershipInvoice.cancel")}</button>
          </div>
        </li>
      ))}
    </ul>
  );
}
