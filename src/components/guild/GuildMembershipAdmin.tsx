import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ChevronRight, Download, Loader2, Search, UserRoundCog } from "lucide-react";
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EntityRequests } from "@/components/join/EntityRequests";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { entityPath } from "@/lib/entityLinks";
import {
  deadline, deadlines, filterPayers, freeSeats, isLive, payersCsv, summary, type JournalEntry, type Overview, type Payer, type PayerFilter,
} from "@/lib/membershipAdmin";
import { cn } from "@/lib/utils";

const db = supabase as any; // fonctions des étapes 1 à 6, absentes des types générés
type Ask = { kind: "takeBack"; seatId: string; name: string } | { kind: "referent"; payer: Payer };

/** Réglages → Adhérents : adhésions par payeur, sièges, badges en attente, échéances et journal. Pour les admins de la guilde. */
export function GuildMembershipAdmin({ guildId, userId }: { guildId: string; userId: string }) {
  const { t, i18n } = useTranslation();
  const [ask, setAsk] = useState<Ask | null>(null);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["guild-membership-overview", guildId],
    queryFn: async () => {
      const { data: overview, error } = await db.rpc("guild_membership_overview", { p_guild_id: guildId });
      if (error) throw error;
      return overview as Overview;
    },
  });
  const { data: labels = {} } = useQuery({
    queryKey: ["guild-plan-labels", guildId],
    queryFn: async (): Promise<Record<string, string>> =>
      Object.fromEntries(((await db.from("guild_membership_plans").select("code, label").eq("guild_id", guildId)).data ?? []).map((p: any) => [p.code, p.label])),
  });
  if (isLoading) return <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />;
  if (isError || !data) return <p className="text-sm text-muted-foreground">{t("membershipAdmin.loadFailed")}</p>;

  const s = summary(data);
  const day = (d: string | null) => (d ? new Date(d).toLocaleDateString(i18n.language) : "");
  const plan = (code: string) => labels[code] ?? code;
  const stats: [string, number, boolean][] = [
    ["members", s.members, false], ["payers", s.payers, false], ["seats", s.seats, false],
    ["freeSeats", s.freeSeats, s.oldFreeSeats > 0], ["soon", s.soon, s.soon > 0], ["waiting", s.waiting, s.waiting > 0],
  ];

  return (
    <div className="max-w-3xl space-y-6">
      <header className="space-y-1">
        <h2 className="font-display text-xl font-semibold">{t("membershipAdmin.title")}</h2>
        <p className="text-sm text-muted-foreground">{t("membershipAdmin.hint")}</p>
      </header>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {stats.map(([key, value, warn]) => (
          <div key={key} className={cn("rounded-lg border bg-card px-3 py-2", warn ? "border-primary/50" : "border-border")}>
            <dt className="text-xs text-muted-foreground">{t(`membershipAdmin.stats.${key}`)}</dt>
            <dd className="font-display text-xl font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>

      <Tabs defaultValue="todo">
        <TabsList className="flex-wrap">
          <TabsTrigger value="todo">{t("membershipAdmin.tabs.todo")}</TabsTrigger>
          <TabsTrigger value="payers">{t("membershipAdmin.tabs.payers")}</TabsTrigger>
          <TabsTrigger value="journal">{t("membershipAdmin.tabs.journal")}</TabsTrigger>
        </TabsList>
        <TabsContent value="todo" className="space-y-8 pt-4">
          <Todo data={data} guildId={guildId} userId={userId} day={day} onChanged={refetch} />
        </TabsContent>
        <TabsContent value="payers" className="pt-4">
          <Payers payers={data.payers} day={day} plan={plan} onAsk={setAsk} />
        </TabsContent>
        <TabsContent value="journal" className="pt-4">
          <Journal entries={data.journal} day={day} />
        </TabsContent>
      </Tabs>
      {ask && <AskDialog ask={ask} guildId={guildId} onClose={() => setAsk(null)} onDone={refetch} />}
    </div>
  );
}

function Todo({ data, guildId, userId, day, onChanged }: { data: Overview; guildId: string; userId: string; day: (d: string | null) => string; onChanged: () => void }) {
  const { t } = useTranslation();
  const due = deadlines(data.payers);
  const free = freeSeats(data.payers).old;
  const waiting = data.waiting.filter((w) => !w.can_decide);
  const nothing = !due.length && !free.length && !waiting.length;
  return (
    <>
      {/* Badges et fiches que l'admin peut décider lui-même. */}
      <EntityRequests guildId={guildId} userId={userId} onDecided={onChanged} />
      {due.length > 0 && (
        <List title={t("membershipAdmin.todo.deadlines")} hint={t("membershipAdmin.todo.deadlinesHint")}>
          {due.map((p) => (
            <li key={p.key} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
              <PayerName payer={p} />
              <span className="text-xs text-muted-foreground">
                {[t(deadline(p) === "ended" ? "membershipAdmin.ended" : "membershipAdmin.ends", { date: day(p.ends) }), p.referent_name && t("membershipAdmin.referent", { name: p.referent_name })].filter(Boolean).join(" · ")}
              </span>
            </li>
          ))}
        </List>
      )}
      {waiting.length > 0 && (
        <List title={t("membershipAdmin.todo.waiting")} hint={t("membershipAdmin.todo.waitingHint")}>
          {waiting.map((w) => (
            <li key={w.id} className="px-4 py-2.5">
              {t("membershipAdmin.todo.waitingLine", { person: w.person ?? t("membershipAdmin.someone"), entity: w.entity_name ?? "" })}
              <span className="block text-xs text-muted-foreground">{t("membershipAdmin.todo.waitingSince", { date: day(w.since), name: w.referent_name ?? t("membershipAdmin.someone") })}</span>
            </li>
          ))}
        </List>
      )}
      {free.length > 0 && (
        <List title={t("membershipAdmin.todo.freeSeats")} hint={t("membershipAdmin.todo.freeSeatsHint")}>
          {free.map(({ payer, seat }) => (
            <li key={seat.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
              <PayerName payer={payer} />
              <span className="text-xs text-muted-foreground">{t("membershipAdmin.freeSince", { date: day(seat.free_since) })}</span>
            </li>
          ))}
        </List>
      )}
      {nothing && <p className="text-sm text-muted-foreground">{t("membershipAdmin.todo.nothing")}</p>}
    </>
  );
}

function List({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <header>
        <h3 className="font-display text-lg font-semibold">{title}</h3>
        <p className="text-sm text-muted-foreground">{hint}</p>
      </header>
      <ul className="divide-y divide-border rounded-xl border border-border bg-card text-sm">{children}</ul>
    </section>
  );
}

const payerPath = (p: Payer) => (p.kind === "entity" ? entityPath(p.entity_type!, p.entity_id!) : `/users/${p.user_id}`);

function PayerName({ payer: p }: { payer: Payer }) {
  const { t } = useTranslation();
  return <Link to={payerPath(p)} className="min-w-0 break-words font-medium hover:underline">{p.name ?? t("membershipAdmin.someone")}</Link>;
}

function Payers({ payers, day, plan, onAsk }: { payers: Payer[]; day: (d: string | null) => string; plan: (c: string) => string; onAsk: (a: Ask) => void }) {
  const { t } = useTranslation();
  const [text, setText] = useState("");
  const [filter, setFilter] = useState<PayerFilter>("all");
  const shown = filterPayers(payers, text, filter);
  const exportCsv = () => {
    const csv = payersCsv(shown, {
      headers: ["payer", "kind", "referent", "plans", "seats", "occupied", "ends", "state", "method"].map((k) => t(`membershipAdmin.csv.${k}`)),
      kind: (k) => t(`membershipAdmin.kind.${k}`), state: (st) => t(`membershipAdmin.state.${st}`), method: (m) => t(`membershipAdmin.method.${m}`, { defaultValue: m }),
    });
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `adherents-${new Date().toISOString().slice(0, 10)}.csv` });
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <div className="relative min-w-0 flex-1 basis-48">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input aria-label={t("membershipAdmin.search")} placeholder={t("membershipAdmin.search")} className="pl-8" value={text} onChange={(e) => setText(e.target.value)} />
        </div>
        <select aria-label={t("membershipAdmin.filter.label")} className="rounded-md border border-input bg-background px-3 py-2 text-sm" value={filter} onChange={(e) => setFilter(e.target.value as PayerFilter)}>
          {(["all", "entity", "person", "attention"] as const).map((f) => <option key={f} value={f}>{t(`membershipAdmin.filter.${f}`)}</option>)}
        </select>
        <Button size="sm" variant="outline" onClick={exportCsv} disabled={!shown.length}><Download className="mr-1.5 h-4 w-4" />{t("membershipAdmin.export")}</Button>
      </div>
      {!shown.length && <p className="text-sm text-muted-foreground">{t(payers.length ? "membershipAdmin.noMatch" : "membershipAdmin.none")}</p>}
      <ul className="space-y-2">
        {shown.map((p) => <PayerRow key={p.key} payer={p} day={day} plan={plan} onAsk={onAsk} />)}
      </ul>
    </div>
  );
}

function PayerRow({ payer: p, day, plan, onAsk }: { payer: Payer; day: (d: string | null) => string; plan: (c: string) => string; onAsk: (a: Ask) => void }) {
  const { t } = useTranslation();
  const live = p.seats.filter((s) => isLive(s.ends, Date.now()));
  const state = deadline(p);
  return (
    <li>
      <details className="group rounded-xl border border-border bg-card text-sm">
        <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 [&::-webkit-details-marker]:hidden">
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" aria-hidden />
          <span className="min-w-0 flex-1 basis-40 break-words font-medium">{p.name ?? t("membershipAdmin.someone")}</span>
          <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            <Badge variant="outline" className="font-normal">{t(`membershipAdmin.kind.${p.kind}`)}</Badge>
            {live.length > 0 && <span className="tabular-nums">{t("membershipAdmin.occupied", { used: live.filter((s) => s.occupant_id).length, total: live.length })}</span>}
            <Badge variant={state === "soon" || state === "ended" || p.past_due ? "default" : "secondary"} className="font-normal">
              {p.past_due ? t("membershipAdmin.state.past_due") : t(`membershipAdmin.state.${state}`)}{p.ends && state !== "renews" ? ` · ${day(p.ends)}` : ""}
            </Badge>
          </span>
        </summary>
        <div className="space-y-3 border-t border-border px-4 py-3">
          <p className="text-xs text-muted-foreground">
            {[p.plans.map(plan).join(", "), p.methods.map((m) => t(`membershipAdmin.method.${m}`, { defaultValue: m })).join(", "),
              state === "renews" && p.ends && t("membershipAdmin.renewsOn", { date: day(p.ends) })].filter(Boolean).join(" · ")}
          </p>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link to={payerPath(p)} className="text-xs text-primary underline-offset-2 hover:underline">{t(p.kind === "entity" ? "membershipAdmin.openEntity" : "membershipAdmin.openProfile")}</Link>
            {p.kind === "entity" && (
              <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                {p.referent_name ? t("membershipAdmin.referent", { name: p.referent_name }) : t("membershipAdmin.noReferent")}
                {p.members.length > 0 && <Button size="sm" variant="outline" onClick={() => onAsk({ kind: "referent", payer: p })}><UserRoundCog className="mr-1.5 h-4 w-4" />{t(p.referent_id ? "membershipAdmin.referentDialog.replace" : "membershipAdmin.referentDialog.name")}</Button>}
              </span>
            )}
          </div>
          {p.seats.length > 0 && (
            <ul className="divide-y divide-border rounded-lg border border-border">
              {p.seats.map((s) => (
                <li key={s.id} className={cn("flex flex-wrap items-center justify-between gap-2 px-3 py-2", !isLive(s.ends, Date.now()) && "opacity-60")}>
                  <span className="min-w-0 flex-1 basis-40 break-words">
                    {s.occupant_id ? <Link to={`/users/${s.occupant_id}`} className="hover:underline">{s.occupant_name ?? t("membershipAdmin.someone")}</Link> : t("membershipAdmin.free")}
                    <span className="block text-xs text-muted-foreground">
                      {[s.destination && t(`seatSpaces.destination.${s.destination}`), s.occupant_entity, s.occupant_id ? s.since && t("seatSpaces.since", { date: day(s.since) }) : s.free_since && t("membershipAdmin.freeSince", { date: day(s.free_since) }),
                        s.ends && t(isLive(s.ends, Date.now()) ? "membershipAdmin.until" : "membershipAdmin.ended", { date: day(s.ends) })].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  {s.occupant_id && isLive(s.ends, Date.now()) && s.occupant_id !== p.referent_id && (
                    <Button size="sm" variant="ghost" onClick={() => onAsk({ kind: "takeBack", seatId: s.id, name: s.occupant_name ?? t("membershipAdmin.someone") })}>{t("seatSpaces.takeBack.button")}</Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </details>
    </li>
  );
}

function Journal({ entries, day }: { entries: JournalEntry[]; day: (d: string | null) => string }) {
  const { t } = useTranslation();
  if (!entries.length) return <p className="text-sm text-muted-foreground">{t("membershipAdmin.journal.none")}</p>;
  const someone = t("membershipAdmin.someone");
  const shows = (e: JournalEntry) => !!e.actor && !e.by_self;
  return (
    <ol className="divide-y divide-border rounded-xl border border-border bg-card text-sm">
      {entries.map((e, i) => (
        <li key={i} className="grid gap-0.5 px-4 py-2.5 sm:grid-cols-[6.5rem_1fr] sm:gap-3">
          <time dateTime={e.at} className="text-xs tabular-nums text-muted-foreground sm:pt-0.5">{day(e.at)}</time>
          <span className="min-w-0 break-words">
            {t(`membershipAdmin.journal.${e.source}.${e.action}`, {
              person: e.person ?? someone, previous: e.previous ?? someone, entity: e.entity_name ?? t("membershipAdmin.journal.gift"),
              defaultValue: `${e.source} ${e.action}`,
            })}
            {(e.reason || shows(e)) && (
              <span className="block text-xs text-muted-foreground">
                {[shows(e) && t("membershipAdmin.journal.by", { name: e.actor }), e.reason].filter(Boolean).join(" · ")}
              </span>
            )}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Reprendre un siège ou nommer le référent d'une entité : un admin de la guilde donne toujours un motif. */
function AskDialog({ ask, guildId, onClose, onDone }: { ask: Ask; guildId: string; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [reason, setReason] = useState("");
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);
  const p = ask.kind === "referent" ? ask.payer : null;
  const confirm = async () => {
    setBusy(true);
    const { error } = p
      ? await db.rpc("set_referent", { p_guild_id: guildId, p_entity_type: p.entity_type, p_entity_id: p.entity_id, p_user_id: target, p_reason: reason.trim() })
      : await db.rpc("take_back_seat", { p_seat_id: ask.kind === "takeBack" ? ask.seatId : null, p_reason: reason.trim() });
    setBusy(false);
    if (error) { toast({ title: t(`seatSpaces.errors.${error.message}`, { defaultValue: t("seatSpaces.errors.other") }), variant: "destructive" }); return; }
    toast({ title: t(p ? "seatSpaces.transfer.done" : "seatSpaces.takeBack.done") });
    onDone();
    onClose();
  };
  return (
    <AlertDialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{p ? t(p.referent_id ? "membershipAdmin.referentDialog.replaceTitle" : "membershipAdmin.referentDialog.nameTitle", { entity: p.name ?? "" }) : t("seatSpaces.takeBack.title", { name: ask.kind === "takeBack" ? ask.name : "" })}</AlertDialogTitle>
          <AlertDialogDescription>{p ? t("membershipAdmin.referentDialog.text", { name: p.referent_name ?? "" }) : t("seatSpaces.takeBack.text")}</AlertDialogDescription>
        </AlertDialogHeader>
        <div className="space-y-3">
          {p && (
            <div className="space-y-1.5">
              <Label htmlFor="admin-referent">{t("seatSpaces.transfer.to")}</Label>
              <select id="admin-referent" className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={target} onChange={(e) => setTarget(e.target.value)}>
                <option value="">{t("seatSpaces.transfer.choose")}</option>
                {p.members.map((m) => <option key={m.id} value={m.id}>{m.name ?? t("membershipAdmin.someone")}</option>)}
              </select>
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="admin-reason">{t("membershipAdmin.reason")}</Label>
            <Input id="admin-reason" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
            <p className="text-xs text-muted-foreground">{t("membershipAdmin.reasonHint")}</p>
          </div>
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>{t("seatSpaces.cancel")}</AlertDialogCancel>
          <Button disabled={busy || !reason.trim() || (!!p && !target)} onClick={confirm}>{busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}{t(p ? "seatSpaces.transfer.confirm" : "seatSpaces.takeBack.confirm")}</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
