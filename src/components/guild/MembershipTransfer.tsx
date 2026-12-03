import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { callFunction } from "@/lib/callFunction";

export const transfersKey = (guildId: string, userId?: string) => ["guild-transfers", guildId, userId ?? "admin"];

export const orderMoney = (cents: number | null, currency: string, locale: string) =>
  ((cents ?? 0) / 100).toLocaleString(locale, { style: "currency", currency: currency.toUpperCase(), maximumFractionDigits: 2 });

const FIELDS = [
  { key: "name", required: true, wide: true, auto: "organization" },
  { key: "line1", required: true, wide: true, auto: "street-address" },
  { key: "postal_code", required: true, wide: false, auto: "postal-code" },
  { key: "city", required: true, wide: false, auto: "address-level2" },
  { key: "country", required: true, wide: false, auto: "country" },
  { key: "company_number", required: false, wide: false, auto: "off" },
  { key: "reference", required: false, wide: true, auto: "off" },
] as const;

/** Bouton « Payer par virement » et adresse de facturation. `order` : mêmes champs que le paiement par carte. */
export function MembershipTransferButton({ guildId, userId, email, order, total, disabled }: {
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
    const { error } = await callFunction("guild-membership-transfer", { action: "request", ...order, billing });
    setBusy(false);
    if (error) {
      toast({ title: t("membershipTransfer.failed"), description: t(`orderErrors.${error.code}`, { defaultValue: t("orderErrors.other") }), variant: "destructive" });
      return;
    }
    setOpen(false);
    toast({ title: t("membershipTransfer.created"), description: t("membershipTransfer.createdHint", { email }) });
    qc.invalidateQueries({ queryKey: transfersKey(guildId, userId) });
  };

  return (
    <>
      <Button size="sm" variant="outline" className="w-full gap-1.5" disabled={disabled} onClick={() => setOpen(true)}>
        <FileText className="h-3.5 w-3.5" /> {t("membershipTransfer.button")}
      </Button>
      <Dialog open={open} onOpenChange={(v) => !busy && setOpen(v)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("membershipTransfer.title", { total })}</DialogTitle>
            <DialogDescription>{t("membershipTransfer.text")}</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              {FIELDS.map((f) => (
                <div key={f.key} className={f.wide ? "col-span-2 space-y-1" : "space-y-1"}>
                  <Label htmlFor={`billing-${f.key}`} className="text-xs">{t(`membershipTransfer.fields.${f.key}`)}</Label>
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
              <Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(false)}>{t("membershipTransfer.back")}</Button>
              <Button type="submit" disabled={busy}>{busy && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}{t("membershipTransfer.submit")}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

interface AwaitedTransfer { id: string; plan_code: string; amount_due_cents: number; currency: string; reference: string; invoice_number: string | null; received_at: string | null; billing: { name?: string } | null }

/** Virements demandés par la personne et pas encore confirmés. */
export function MyAwaitedTransfers({ guildId, userId, labels }: { guildId: string; userId: string; labels: Record<string, string> }) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);
  const db = supabase as any; // colonnes ajoutées à l'étape 3, absentes des types générés
  const { data, refetch } = useQuery({
    queryKey: transfersKey(guildId, userId),
    queryFn: async () => {
      const { data: rows } = await db.from("guild_seat_orders")
        .select("id, plan_code, amount_due_cents, currency, reference, invoice_number, received_at, billing")
        .eq("guild_id", guildId).eq("ordered_by", userId).eq("payment_method", "transfer").eq("status", "pending").order("created_at");
      const orders = (rows ?? []) as AwaitedTransfer[];
      const { data: settings } = orders.length
        ? await db.from("guild_transfer_settings").select("instructions").eq("guild_id", guildId).maybeSingle()
        : { data: null };
      return { orders, instructions: (settings?.instructions ?? null) as string | null };
    },
  });
  if (!data?.orders.length) return null;
  const locale = i18n.language || "fr";

  const cancel = async (id: string) => {
    if (!window.confirm(t("membershipTransfer.cancelConfirm"))) return;
    setBusyId(id);
    const { error } = await callFunction("guild-membership-transfer", { action: "cancel", order_id: id });
    setBusyId(null);
    if (error) toast({ title: t("membershipTransfer.cancelFailed"), description: t(`orderErrors.${error.code}`, { defaultValue: t("orderErrors.other") }), variant: "destructive" });
    refetch();
  };

  return (
    <div className="space-y-2 rounded-md border border-border bg-muted/30 p-3 text-sm">
      <p className="font-medium">{t("membershipTransfer.pending")}</p>
      <ul className="space-y-2">
        {data.orders.map((o) => (
          <li key={o.id} className="space-y-0.5">
            <p>{[labels[o.plan_code] ?? o.plan_code, o.billing?.name, orderMoney(o.amount_due_cents, o.currency, locale)].filter(Boolean).join(" · ")}</p>
            <p className="text-xs text-muted-foreground">{t("membershipTransfer.communication", { reference: o.invoice_number ?? o.reference })}</p>
            {!o.received_at && (
              <button type="button" className="text-xs text-muted-foreground underline underline-offset-2" disabled={busyId === o.id} onClick={() => cancel(o.id)}>{t("membershipTransfer.cancel")}</button>
            )}
          </li>
        ))}
      </ul>
      {data.instructions && <p className="whitespace-pre-line text-xs">{data.instructions}</p>}
      <p className="text-xs text-muted-foreground">{t("membershipTransfer.pendingHint")}</p>
    </div>
  );
}
