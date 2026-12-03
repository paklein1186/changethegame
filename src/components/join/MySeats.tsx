import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Copy, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EntityPicker } from "@/components/join/EntityPicker";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { entityPath } from "@/lib/entityLinks";
import { joinPath, type JoinEntity } from "@/lib/joinGuild";

const db = supabase as any; // tables et fonctions des étapes 1 à 4, absentes des types générés

export interface OccupiedSeat { id: string; destination: "membres" | "tiers" | null; payer_name: string | null; entity_id: string | null; entity_name: string | null }
export interface MyBadge { id: string; entity_type: "GUILD" | "COMPANY"; entity_id: string; name: string; status: "pending" | "validated" | "refused"; referent: boolean }

/** Siège offert à un tiers, pas encore rattaché : « qui je représente ». Peut attendre. */
export function RepresentEntity({ guildId, seat, onDone }: { guildId: string; seat: OccupiedSeat; onDone: () => void }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [entity, setEntity] = useState<JoinEntity | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const { data, error } = await db.rpc("name_seat_entity", { p_seat_id: seat.id, p_entity_type: entity!.entity_type, p_entity_id: entity!.id });
    setBusy(false);
    if (error) { toast({ title: t(error.message === "payer_entity" ? "joinGuild.represent.payer" : "joinGuild.entity.errors.other"), variant: "destructive" }); return; }
    toast({ title: t(data === "validated" ? "joinGuild.badges.active" : "joinGuild.badges.asked") });
    onDone();
  };
  return (
    <section className="space-y-3 rounded-xl border border-primary/40 bg-card p-4">
      <header className="space-y-1">
        <h2 className="font-display text-lg font-semibold">{t("joinGuild.represent.title")}</h2>
        <p className="text-sm text-muted-foreground">{seat.payer_name ? t("joinGuild.represent.hintPaid", { payer: seat.payer_name }) : t("joinGuild.represent.hint")}</p>
      </header>
      <EntityPicker guildId={guildId} value={entity} onChange={setEntity} />
      {entity && <Button size="sm" disabled={busy} onClick={save}>{busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}{t("joinGuild.represent.save")}</Button>}
    </section>
  );
}

/** Badges d'appartenance de la personne dans cette guilde, et demande d'un badge sans siège. */
export function MyBadges({ guildId, badges, canAsk, onChanged }: { guildId: string; badges: MyBadge[]; canAsk: boolean; onChanged: () => void }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [entity, setEntity] = useState<JoinEntity | null>(null);
  const [busy, setBusy] = useState(false);
  if (!badges.length && !canAsk) return null;
  const ask = async () => {
    setBusy(true);
    const { data, error } = await db.rpc("request_affiliation", { p_guild_id: guildId, p_entity_type: entity!.entity_type, p_entity_id: entity!.id });
    setBusy(false);
    if (error) { toast({ title: t("joinGuild.entity.errors.other"), variant: "destructive" }); return; }
    toast({ title: t(data === "validated" ? "joinGuild.badges.active" : "joinGuild.badges.asked") });
    setEntity(null);
    setOpen(false);
    onChanged();
  };
  return (
    <section className="space-y-3">
      <h2 className="font-display text-lg font-semibold">{t("joinGuild.badges.title")}</h2>
      {badges.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {badges.map((b) => (
            <li key={b.id}>
              <Badge variant={b.status === "validated" ? "default" : "outline"} className="gap-1.5">
                <Link to={entityPath(b.entity_type, b.entity_id)}>{b.name}</Link>
                {(b.referent || b.status !== "validated") && <span className="font-normal">· {t(b.referent ? "joinGuild.badges.referent" : `joinGuild.badges.${b.status}`)}</span>}
              </Badge>
            </li>
          ))}
        </ul>
      )}
      {canAsk && (open ? (
        <div className="space-y-3 rounded-xl border border-border bg-card p-4">
          <EntityPicker guildId={guildId} value={entity} onChange={setEntity} />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={!entity || busy} onClick={ask}>{busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}{t("joinGuild.badges.ask")}</Button>
            <Button size="sm" variant="ghost" onClick={() => { setOpen(false); setEntity(null); }}>{t("joinGuild.back")}</Button>
          </div>
        </div>
      ) : <Button size="sm" variant="outline" onClick={() => setOpen(true)}>{t("joinGuild.badges.add")}</Button>)}
    </section>
  );
}

interface SeatToken { id: string; code: string; destination: "membres" | "tiers" | null; used: boolean; payer_id: string | null; payer_name: string | null }

/** Jetons des sièges que la personne gère (la base choisit lesquels) : un lien à transmettre par siège libre. */
export function SeatTokens({ guildId, userId }: { guildId: string; userId: string }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const { data: groups = [] } = useQuery({
    queryKey: ["join-seat-tokens", guildId, userId],
    queryFn: async () => {
      const { data } = await db.rpc("my_seat_tokens", { p_guild_id: guildId });
      const seats = (data ?? []) as SeatToken[];
      return [...new Set(seats.map((s) => s.payer_id ?? ""))].map((key) => {
        const own = seats.filter((s) => (s.payer_id ?? "") === key);
        return { key, name: own[0].payer_name, seats: own };
      });
    },
  });
  if (!groups.length) return null;
  const copy = (code: string) => {
    const url = `${window.location.origin}${joinPath(guildId, { siege: code })}`;
    navigator.clipboard.writeText(url).then(() => toast({ title: t("joinGuild.tokens.copied") }), () => toast({ title: url }));
  };
  return (
    <section className="space-y-3">
      <header className="space-y-1">
        <h2 className="font-display text-lg font-semibold">{t("joinGuild.tokens.title")}</h2>
        <p className="text-sm text-muted-foreground">{t("joinGuild.tokens.hint")}</p>
      </header>
      {groups.map((g) => (
        <div key={g.key} className="rounded-xl border border-border bg-card p-3 text-sm">
          <p className="font-medium">
            {[g.name, t("joinGuild.tokens.used", { used: g.seats.filter((s) => s.used).length, total: g.seats.length })].filter(Boolean).join(" · ")}
          </p>
          <ul className="mt-2 space-y-1.5">
            {g.seats.filter((s) => !s.used).map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3">
                <span className="min-w-0"><span className="font-mono">{s.code}</span> {s.destination && <span className="block text-xs text-muted-foreground sm:inline">{t(`joinGuild.tokens.${s.destination}`)}</span>}</span>
                <Button size="sm" variant="outline" className="shrink-0" onClick={() => copy(s.code)}><Copy className="mr-1.5 h-3.5 w-3.5" />{t("joinGuild.tokens.copy")}</Button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
