import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, ExternalLink, FileText, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { callFunction } from "@/lib/callFunction";
import { DiscoverCtg } from "@/components/join/DiscoverCtg";
import { type BankDetails, epcPayload, formatIban } from "@/lib/sepaTransfer";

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

export interface TransferInfo extends BankDetails { instructions: string | null }

/** Code QR de virement : l'app bancaire remplit bénéficiaire, IBAN, montant et communication. */
function TransferQr({ payload }: { payload: string }) {
  const { t } = useTranslation();
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    // Chargé seulement ici : la bibliothèque ne sert qu'aux virements.
    import("qrcode").then((QR) => QR.toDataURL(payload, { errorCorrectionLevel: "M", margin: 1, width: 176 }))
      .then((url) => { if (live) setSrc(url); }).catch(() => { if (live) setSrc(null); });
    return () => { live = false; };
  }, [payload]);
  if (!src) return null;
  return (
    <figure className="flex shrink-0 flex-col items-center gap-1">
      {/* Fond blanc dans les deux thèmes : les apps bancaires lisent mal un code clair sur fond sombre. */}
      <img src={src} alt={t("membershipTransfer.qrAlt")} width={144} height={144} className="rounded-md bg-white p-1" />
      <figcaption className="max-w-[9rem] text-center text-[11px] leading-tight text-muted-foreground">{t("membershipTransfer.qr")}</figcaption>
    </figure>
  );
}

function CopyValue({ value, display }: { value: string; display?: string }) {
  const { t } = useTranslation();
  const [done, setDone] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 1500); } catch { /* presse-papiers refusé */ }
  };
  return (
    <span className="inline-flex items-center gap-1">
      <span className="break-all font-mono">{display ?? value}</span>
      <button type="button" onClick={copy} className="rounded p-0.5 text-muted-foreground hover:text-foreground" aria-label={t("membershipTransfer.copy")}>
        {done ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
      </button>
    </span>
  );
}

/** Qui paie, combien, à qui et avec quelle communication. Sans coordonnées réglées par la guilde : la facture les donnera. */
export function TransferDetails({ info, payer, amountCents, currency, reference }: {
  info: TransferInfo | null; payer?: string | null; amountCents: number; currency: string; reference: string;
}) {
  const { t, i18n } = useTranslation();
  const qr = info ? epcPayload({ ...info, amountCents, currency, text: reference }) : null;
  const rows: [string, React.ReactNode][] = [
    ...(payer ? [[t("membershipTransfer.payer"), payer] as [string, React.ReactNode]] : []),
    [t("membershipTransfer.amount"), orderMoney(amountCents, currency, i18n.language || "fr")],
    ...(info?.beneficiary ? [[t("membershipTransfer.beneficiary"), info.beneficiary] as [string, React.ReactNode]] : []),
    ...(info?.iban ? [["IBAN", <CopyValue key="iban" value={info.iban} display={formatIban(info.iban)} />] as [string, React.ReactNode]] : []),
    ...(info?.bic ? [["BIC", <span key="bic" className="font-mono">{info.bic}</span>] as [string, React.ReactNode]] : []),
    [t("membershipTransfer.reference"), <CopyValue key="ref" value={reference} />],
  ];
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-start gap-4">
        <dl className="min-w-[12rem] flex-1 space-y-1 text-sm">
          {rows.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-3">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="text-right font-medium tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        {qr && <TransferQr payload={qr} />}
      </div>
      {info?.instructions && <p className="whitespace-pre-line text-xs">{info.instructions}</p>}
      {!info?.iban && !info?.instructions && <p className="text-xs text-muted-foreground">{t("membershipTransfer.noDetails")}</p>}
    </div>
  );
}

interface TransferDone { amount_cents: number; currency: string; reference: string; payer: string | null; instructions: string | null; beneficiary: string | null; iban: string | null; bic: string | null }

/** Bouton « Payer par virement » et adresse de facturation. `order` : mêmes champs que le paiement par carte. */
export function MembershipTransferButton({ guildId, userId, email, order, total, disabled, after }: {
  guildId: string;
  userId: string;
  email: string;
  order: Record<string, unknown>;
  total: string;
  disabled: boolean;
  /** Une fois la demande faite : revenir au site d'où la personne vient. */
  after?: { href: string; label: string } | null;
}) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [billing, setBilling] = useState<Record<string, string>>({ country: "BE" });
  const [done, setDone] = useState<TransferDone | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const { data, error } = await callFunction<TransferDone>("guild-membership-transfer", { action: "request", ...order, billing });
    setBusy(false);
    if (error || !data) {
      toast({ title: t("membershipTransfer.failed"), description: t(`orderErrors.${error?.code}`, { defaultValue: t("orderErrors.other") }), variant: "destructive" });
      return;
    }
    // La fenêtre reste ouverte sur ce qu'il reste à faire : le virement lui-même.
    setDone(data);
    qc.invalidateQueries({ queryKey: transfersKey(guildId, userId) });
  };

  return (
    <>
      <Button size="sm" variant="outline" className="w-full gap-1.5" disabled={disabled} onClick={() => setOpen(true)}>
        <FileText className="h-3.5 w-3.5" /> {t("membershipTransfer.button")}
      </Button>
      <Dialog open={open} onOpenChange={(v) => { if (busy) return; setOpen(v); if (!v) setDone(null); }}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          {done ? (
            <>
              <DialogHeader>
                <DialogTitle>{t("membershipTransfer.doneTitle")}</DialogTitle>
                <DialogDescription>{t("membershipTransfer.doneText", { email })}</DialogDescription>
              </DialogHeader>
              <TransferDetails
                info={done}
                payer={done.payer}
                amountCents={done.amount_cents}
                currency={done.currency}
                reference={done.reference}
              />
              <p className="text-xs text-muted-foreground">{t("membershipTransfer.pendingHint")}</p>
              <DiscoverCtg compact />
              <DialogFooter className="gap-2">
                <Button type="button" variant={after ? "outline" : "default"} onClick={() => { setOpen(false); setDone(null); }}>{t("membershipTransfer.close")}</Button>
                {after && <Button asChild><a href={after.href}>{after.label}<ExternalLink className="ml-1.5 h-4 w-4" /></a></Button>}
              </DialogFooter>
            </>
          ) : (<>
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
          </>)}
        </DialogContent>
      </Dialog>
    </>
  );
}

interface AwaitedTransfer { id: string; plan_code: string; amount_due_cents: number; currency: string; reference: string; invoice_number: string | null; received_at: string | null; billing: { name?: string } | null }

/** Virements demandés par la personne et pas encore confirmés. */
export function MyAwaitedTransfers({ guildId, userId, labels }: { guildId: string; userId: string; labels: Record<string, string> }) {
  const { t } = useTranslation();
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
        ? await db.from("guild_transfer_settings").select("instructions, beneficiary, iban, bic").eq("guild_id", guildId).maybeSingle()
        : { data: null };
      return { orders, info: (settings ?? null) as TransferInfo | null };
    },
  });
  if (!data?.orders.length) return null;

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
      <ul className="space-y-3">
        {data.orders.map((o) => (
          <li key={o.id} className="space-y-1.5">
            <p className="text-xs text-muted-foreground">{labels[o.plan_code] ?? o.plan_code}</p>
            <TransferDetails info={data.info} payer={o.billing?.name} amountCents={o.amount_due_cents} currency={o.currency} reference={o.invoice_number ?? o.reference} />
            {!o.received_at && (
              <button type="button" className="text-xs text-muted-foreground underline underline-offset-2" disabled={busyId === o.id} onClick={() => cancel(o.id)}>{t("membershipTransfer.cancel")}</button>
            )}
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">{t("membershipTransfer.pendingHint")}</p>
    </div>
  );
}
