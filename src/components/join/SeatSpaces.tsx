import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Copy, CreditCard, Loader2, Mail, RefreshCw, UserRoundCog } from "lucide-react";
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MembershipPayment, openStripePage } from "@/components/guild/MembershipPayment";
import { orderMoney } from "@/components/guild/MembershipTransfer";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { callFunction } from "@/lib/callFunction";
import { entityPath } from "@/lib/entityLinks";
import { joinPath } from "@/lib/joinGuild";
import { orderRenewal, type SeatOrder, type SeatRow } from "@/lib/seatSpaces";

const db = supabase as any; // fonctions des étapes 1 à 5, absentes des types générés

interface Space {
  guild_id: string; guild_name: string; entity_type: "GUILD" | "COMPANY" | null; entity_id: string | null; entity_name: string | null;
  referent_id: string | null; referent_name: string | null; can_manage: boolean; members: { id: string; name: string | null }[]; orders: SeatOrder[];
}
type Ask = { kind: "takeBack" | "newLink" | "giveBack"; seatId: string; name: string } | { kind: "transfer"; space: Space };

export const seatSpacesKey = (userId: string) => ["seat-spaces", userId];

/**
 * L'espace du référent. Dans une guilde (`guildId`) : les entités que la personne suit et les sièges qu'elle a offerts.
 * Dans l'admin d'une entité (`entity`) : toutes les guildes où elle a des sièges ou un référent.
 */
export function SeatSpaces({ userId, guildId, entity, returnUrl, onChanged }: {
  userId: string; guildId?: string; entity?: { type: "GUILD" | "COMPANY"; id: string }; returnUrl?: string; onChanged?: () => void;
}) {
  const { t } = useTranslation();
  const [ask, setAsk] = useState<Ask | null>(null);
  const { data: spaces, isLoading, isError } = useQuery({
    queryKey: [...seatSpacesKey(userId), guildId ?? null, entity?.id ?? null],
    queryFn: async () => {
      const { data, error } = await db.rpc("seat_spaces", { p_guild_id: guildId ?? null, p_entity_type: entity?.type ?? null, p_entity_id: entity?.id ?? null });
      if (error) throw error;
      return (data ?? []) as Space[];
    },
  });
  if (entity && isLoading) return <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />;
  if (isError) return <p className="text-sm text-muted-foreground">{t("seatSpaces.loadFailed")}</p>;
  if (!spaces?.length) return entity ? <p className="text-sm text-muted-foreground">{t("seatSpaces.none")}</p> : null;
  return (
    <>
      {spaces.map((s) => (
        <section key={`${s.guild_id}-${s.entity_id}`} className="space-y-3">
          <header className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <h2 className="break-words font-display text-lg font-semibold">
                {entity ? <Link to={joinPath(s.guild_id)} className="hover:underline">{s.guild_name}</Link>
                  : s.entity_id ? <Link to={entityPath(s.entity_type!, s.entity_id)} className="hover:underline">{s.entity_name}</Link> : t("seatSpaces.gifts")}
              </h2>
              {s.entity_id && (
                <p className="text-sm text-muted-foreground">
                  {s.referent_id === userId ? t("seatSpaces.youReferent") : s.referent_id ? t("seatSpaces.referent", { name: s.referent_name ?? t("seatSpaces.someone") }) : t("seatSpaces.noReferent")}
                </p>
              )}
            </div>
            {s.entity_id && s.members.length > 0 && (
              <Button size="sm" variant="outline" onClick={() => setAsk({ kind: "transfer", space: s })}>
                <UserRoundCog className="mr-1.5 h-4 w-4" />{t(s.referent_id ? "seatSpaces.transfer.button" : "seatSpaces.transfer.name")}
              </Button>
            )}
          </header>
          {s.orders.map((o) => <Order key={o.key} space={s} order={o} userId={userId} returnUrl={returnUrl ?? `${window.location.origin}${joinPath(s.guild_id)}`} onAsk={setAsk} />)}
          {!s.orders.length && <p className="text-sm text-muted-foreground">{t("seatSpaces.noSeats")}</p>}
          {s.can_manage && s.orders.some((o) => o.seats.some((x) => x.code)) && <p className="text-xs text-muted-foreground">{t("seatSpaces.hint")}</p>}
        </section>
      ))}
      {ask && <AskDialog ask={ask} userId={userId} onClose={() => setAsk(null)} onChanged={onChanged} />}
    </>
  );
}

function Order({ space, order: o, userId, returnUrl, onAsk }: { space: Space; order: SeatOrder; userId: string; returnUrl: string; onAsk: (a: Ask) => void }) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const [renewing, setRenewing] = useState(false);
  const [opening, setOpening] = useState(false);
  const day = (d: string) => new Date(d).toLocaleDateString(i18n.language);
  const renewal = orderRenewal(o);
  const over = renewal === "ended" || renewal === "over";
  const someone = t("seatSpaces.someone");

  const link = (s: SeatRow) => `${window.location.origin}${joinPath(space.guild_id, { siege: s.code })}`;
  const copy = (s: SeatRow) => navigator.clipboard.writeText(link(s)).then(() => toast({ title: t("seatSpaces.copied") }), () => toast({ title: link(s) }));
  const mail = (s: SeatRow) => `mailto:?subject=${encodeURIComponent(t("seatSpaces.mail.subject", { guild: space.guild_name }))}&body=${encodeURIComponent(
    t(space.entity_name ? "seatSpaces.mail.body" : "seatSpaces.mail.bodyGift", { guild: space.guild_name, payer: space.entity_name, link: link(s) }))}`;

  const manage = async () => {
    setOpening(true);
    const { data, error } = await callFunction<{ url?: string }>("guild-euro-portal", { guild_id: space.guild_id, order_id: o.order_id, return_url: returnUrl });
    setOpening(false);
    if (error || !data?.url) { toast({ title: t("seatSpaces.billingFailed"), variant: "destructive" }); return; }
    openStripePage(data.url);
  };

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div className="min-w-0">
          <p className="font-medium">{t("seatSpaces.occupied", { used: o.seats.filter((s) => s.occupant_id).length, total: o.seats.length })}</p>
          <p className="text-xs text-muted-foreground">
            {[o.label ?? o.plan_code, o.ends && t(over ? "seatSpaces.ended" : o.renews ? "seatSpaces.renewsOn" : "seatSpaces.endsOn", { date: day(o.ends) }), o.status === "past_due" && t("seatSpaces.pastDue")].filter(Boolean).join(" · ")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {o.has_billing && <Button size="sm" variant="ghost" disabled={opening} onClick={manage}>{opening ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <CreditCard className="mr-1.5 h-4 w-4" />}{t("seatSpaces.billing")}</Button>}
          {(renewal === "open" || renewal === "ended") && <Button size="sm" variant={renewing ? "ghost" : "default"} aria-expanded={renewing} onClick={() => setRenewing(!renewing)}>{t(renewing ? "seatSpaces.cancel" : "seatSpaces.renew.button")}</Button>}
        </div>
      </div>
      {renewing && <Renew space={space} order={o} ended={renewal === "ended"} returnUrl={returnUrl} />}
      <ul className="divide-y divide-border">
        {o.seats.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
            <span className="min-w-0 flex-1 basis-40 break-words">
              {s.occupant_id ? <Link to={`/users/${s.occupant_id}`} className="font-medium hover:underline">{s.occupant_name ?? someone}</Link> : t("seatSpaces.free")}
              <span className="block text-xs text-muted-foreground">
                {[s.destination && t(`seatSpaces.destination.${s.destination}`), s.occupant_entity, s.since && t("seatSpaces.since", { date: day(s.since) }), s.code].filter(Boolean).join(" · ")}
              </span>
            </span>
            {s.code && (
              <span className="flex shrink-0 items-center gap-1">
                <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={t("seatSpaces.newLink.button", { code: s.code })} title={t("seatSpaces.newLink.button", { code: s.code })} onClick={() => onAsk({ kind: "newLink", seatId: s.id, name: s.code! })}><RefreshCw className="h-4 w-4" /></Button>
                <Button size="icon" variant="ghost" className="h-8 w-8" asChild><a href={mail(s)} aria-label={t("seatSpaces.mail.button", { code: s.code })} title={t("seatSpaces.mail.button", { code: s.code })}><Mail className="h-4 w-4" /></a></Button>
                <Button size="sm" variant="outline" onClick={() => copy(s)}><Copy className="mr-1.5 h-3.5 w-3.5" />{t("seatSpaces.copy")}</Button>
              </span>
            )}
            {s.occupant_id && s.occupant_id === space.referent_id && <span className="text-xs text-muted-foreground">{t("seatSpaces.isReferent")}</span>}
            {s.occupant_id && space.can_manage && !over && s.occupant_id !== space.referent_id && s.occupant_id !== userId && (
              <Button size="sm" variant="ghost" onClick={() => onAsk({ kind: "takeBack", seatId: s.id, name: s.occupant_name ?? someone })}>{t("seatSpaces.takeBack.button")}</Button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Prolonger avec les mêmes sièges, ou une partie. Avant la fin : un seul paiement, la période suivante commence après celle en cours. */
function Renew({ space, order: o, ended, returnUrl }: { space: Space; order: SeatOrder; ended: boolean; returnUrl: string }) {
  const { t, i18n } = useTranslation();
  const [chosen, setChosen] = useState(() => new Set(o.seats.map((s) => s.id)));
  const plan = o.plan!;
  const total = plan.base_amount_cents * chosen.size;
  const toggle = (id: string) => setChosen((c) => { const n = new Set(c); if (!n.delete(id)) n.add(id); return n; });
  return (
    <div className="space-y-4 border-b border-border bg-muted/30 px-4 py-4">
      <fieldset className="space-y-2">
        <legend className="mb-2 font-medium">{t("seatSpaces.renew.which")}</legend>
        {o.seats.map((s) => (
          <div key={s.id} className="flex items-center gap-2">
            <Checkbox id={`renew-${s.id}`} checked={chosen.has(s.id)} onCheckedChange={() => toggle(s.id)} />
            <Label htmlFor={`renew-${s.id}`} className="font-normal">
              {[s.occupant_id ? s.occupant_name ?? t("seatSpaces.someone") : t("seatSpaces.free"), s.destination && t(`seatSpaces.destination.${s.destination}`)].filter(Boolean).join(" · ")}
            </Label>
          </div>
        ))}
      </fieldset>
      <p className="text-xs text-muted-foreground">{ended ? t("seatSpaces.renew.after") : t("seatSpaces.renew.before", { date: o.ends ? new Date(o.ends).toLocaleDateString(i18n.language) : "" })}</p>
      {chosen.size > 0 && (
        <>
          <p className="font-medium tabular-nums">{t("seatSpaces.renew.total", { count: chosen.size, unit: orderMoney(plan.base_amount_cents, plan.currency, i18n.language || "fr"), total: orderMoney(total, plan.currency, i18n.language || "fr") })}</p>
          <MembershipPayment plan={plan} once={!ended} total={total} returnUrl={returnUrl}
            choice={{ guild_id: space.guild_id, plan_code: plan.code, renews_order_id: o.order_id, seat_ids: o.seats.filter((s) => chosen.has(s.id)).map((s) => s.id) }} />
        </>
      )}
    </div>
  );
}

function AskDialog({ ask, userId, onClose, onChanged }: { ask: Ask; userId: string; onClose: () => void; onChanged?: () => void }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [target, setTarget] = useState("");
  const [reason, setReason] = useState("");
  const [leaves, setLeaves] = useState(false);
  const [busy, setBusy] = useState(false);
  const space = ask.kind === "transfer" ? ask.space : null;
  // Le référent en place transmet sans se justifier ; quelqu'un d'autre dit pourquoi.
  const needsReason = !!space?.referent_id && space.referent_id !== userId;
  const first = !!space && !space.referent_id;
  const name = ask.kind === "transfer" ? "" : ask.name;
  const text = first ? "seatSpaces.transfer.textFirst" : `seatSpaces.${ask.kind}.text`;

  const confirm = async () => {
    setBusy(true);
    const { error } = ask.kind === "transfer"
      ? await db.rpc("set_referent", { p_guild_id: space!.guild_id, p_entity_type: space!.entity_type, p_entity_id: space!.entity_id, p_user_id: target, p_reason: reason.trim() || null, p_leaves: leaves })
      : await db.rpc("take_back_seat", { p_seat_id: ask.seatId });
    setBusy(false);
    if (error) { toast({ title: t(`seatSpaces.errors.${error.message}`, { defaultValue: t("seatSpaces.errors.other") }), variant: "destructive" }); return; }
    toast({ title: t(`seatSpaces.${ask.kind}.done`) });
    qc.invalidateQueries({ queryKey: seatSpacesKey(userId) });
    onChanged?.();
    onClose();
  };

  return (
    <AlertDialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t(first ? "seatSpaces.transfer.titleFirst" : `seatSpaces.${ask.kind}.title`, { name })}</AlertDialogTitle>
          <AlertDialogDescription>{t(text, { name })}</AlertDialogDescription>
        </AlertDialogHeader>
        {space && (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="new-referent">{t("seatSpaces.transfer.to")}</Label>
              <select id="new-referent" className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={target} onChange={(e) => setTarget(e.target.value)}>
                <option value="">{t("seatSpaces.transfer.choose")}</option>
                {space.members.map((m) => <option key={m.id} value={m.id}>{m.name ?? t("seatSpaces.someone")}</option>)}
              </select>
            </div>
            {needsReason && (
              <div className="space-y-1.5">
                <Label htmlFor="referent-reason">{t("seatSpaces.transfer.reason")}</Label>
                <Input id="referent-reason" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
              </div>
            )}
            {!first && (
              <div className="flex items-center gap-2">
                <Checkbox id="referent-leaves" checked={leaves} onCheckedChange={(v) => setLeaves(v === true)} />
                <Label htmlFor="referent-leaves" className="font-normal">{t(needsReason ? "seatSpaces.transfer.leavesOther" : "seatSpaces.transfer.leaves", { name: space.referent_name ?? "" })}</Label>
              </div>
            )}
          </div>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>{t("seatSpaces.cancel")}</AlertDialogCancel>
          <Button disabled={busy || (!!space && (!target || (needsReason && !reason.trim())))} onClick={confirm}>{busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}{t(`seatSpaces.${ask.kind}.confirm`)}</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Sièges que la personne occupe dans cette guilde : elle peut en rendre un. Le référent transmet d'abord son rôle. */
export function OccupiedSeats({ userId, seats, onChanged }: { userId: string; seats: { id: string; payer_name: string | null }[]; onChanged: () => void }) {
  const { t } = useTranslation();
  const [ask, setAsk] = useState<Ask | null>(null);
  if (!seats.length) return null;
  return (
    <>
      <ul className="space-y-1">
        {seats.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center justify-between gap-2">
            <span className="min-w-0 break-words text-muted-foreground">{s.payer_name ? t("seatSpaces.seatFrom", { payer: s.payer_name }) : t("seatSpaces.seatGift")}</span>
            <Button size="sm" variant="ghost" onClick={() => setAsk({ kind: "giveBack", seatId: s.id, name: s.payer_name ?? "" })}>{t("seatSpaces.giveBack.button")}</Button>
          </li>
        ))}
      </ul>
      {ask && <AskDialog ask={ask} userId={userId} onClose={() => setAsk(null)} onChanged={onChanged} />}
    </>
  );
}
