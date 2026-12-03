import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Loader2, MapPin, Plus, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EntityPicker } from "@/components/join/EntityPicker";
import { TerritoryPick, type PickedTerritory } from "@/components/join/TerritoryPick";
import { useAffiliationCategories } from "@/hooks/useAffiliationCategories";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { entityPath } from "@/lib/entityLinks";
import { type EntityKind, type JoinEntity } from "@/lib/joinGuild";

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
    if (error) { toast({ title: t(error.message === "payer_entity" ? "joinGuild.represent.payer" : error.message === "nature_not_accepted" ? "joinGuild.entity.errors.nature_not_accepted" : "joinGuild.entity.errors.other"), variant: "destructive" }); return; }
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

/** Badges d'appartenance de la personne dans cette guilde, et demande d'un badge sans siège, autant que nécessaire. */
export function MyBadges({ guildId, userId, badges, canAsk, onChanged }: { guildId: string; userId: string; badges: MyBadge[]; canAsk: boolean; onChanged: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  // Territoires de la personne sur changethegame (pas un badge de la guilde) ; repris par l'onboarding complet.
  const [addingTerritory, setAddingTerritory] = useState(false);
  const territoriesKey = ["my-territories", userId];
  const { data: territories = [] } = useQuery({
    queryKey: territoriesKey,
    queryFn: async (): Promise<PickedTerritory[]> => {
      const { data } = await db.from("user_territories").select("territory_id, territories(name)").eq("user_id", userId);
      return ((data ?? []) as { territory_id: string; territories: { name: string } | null }[])
        .map((r) => ({ id: r.territory_id, name: r.territories?.name ?? "" })).filter((x) => x.name);
    },
  });
  const addTerritory = async (picked: PickedTerritory | null) => {
    if (!picked) return;
    const { error } = await db.from("user_territories").upsert({ user_id: userId, territory_id: picked.id }, { onConflict: "user_id,territory_id", ignoreDuplicates: true });
    if (error) { toast({ title: t("joinGuild.territories.failed"), variant: "destructive" }); return; }
    setAddingTerritory(false);
    qc.invalidateQueries({ queryKey: territoriesKey });
  };
  const removeTerritory = async (id: string) => {
    await db.from("user_territories").delete().eq("user_id", userId).eq("territory_id", id);
    qc.invalidateQueries({ queryKey: territoriesKey });
  };
  const { toast } = useToast();
  // Catégorie choisie (ses natures), ou toutes : chaque catégorie de la guilde a son bouton (un lieu, un partenaire…).
  const [open, setOpen] = useState<{ kinds?: EntityKind[] } | null>(null);
  const { data: guildCategories = [] } = useAffiliationCategories(guildId);
  const [entity, setEntity] = useState<JoinEntity | null>(null);
  const [busy, setBusy] = useState(false);
  // Catégorie de chaque badge, réglée par la guilde (Réglages → Accès → Badges) ; rien si elle n'en a pas.
  const { data: categories } = useQuery({
    queryKey: ["my-badge-categories", guildId, badges.map((b) => b.id).join(",")],
    enabled: badges.length > 0,
    staleTime: 5 * 60_000,
    queryFn: async () => new Map(await Promise.all(badges.map(async (b) => {
      const { data } = await db.rpc("affiliation_category", { p_guild_id: guildId, p_entity_type: b.entity_type, p_entity_id: b.entity_id });
      return [b.id, (data ?? null) as { nom: string; couleur: string } | null] as const;
    }))),
  });
  if (!badges.length && !canAsk) return null;
  const ask = async () => {
    setBusy(true);
    const { data, error } = await db.rpc("request_affiliation", { p_guild_id: guildId, p_entity_type: entity!.entity_type, p_entity_id: entity!.id });
    setBusy(false);
    if (error) { toast({ title: t(error.message === "nature_not_accepted" ? "joinGuild.entity.errors.nature_not_accepted" : "joinGuild.entity.errors.other"), variant: "destructive" }); return; }
    toast({ title: t(data === "validated" ? "joinGuild.badges.active" : "joinGuild.badges.asked") });
    setEntity(null);
    setOpen(null);
    onChanged();
  };
  return (
    <section className="space-y-3">
      <header className="space-y-1">
        <h2 className="font-display text-lg font-semibold">{t("joinGuild.badges.title")}</h2>
        {canAsk && <p className="text-sm text-muted-foreground">{t("joinGuild.badges.hint")}</p>}
      </header>
      {badges.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {badges.map((b) => (
            <li key={b.id}>
              <Badge variant={b.status === "validated" ? "default" : "outline"} className="gap-1.5">
                {categories?.get(b.id) && (
                  <span className="inline-flex items-center gap-1 font-normal">
                    <span className="h-2 w-2 rounded-full ring-1 ring-background" style={{ backgroundColor: categories.get(b.id)!.couleur }} aria-hidden />
                    {categories.get(b.id)!.nom} ·
                  </span>
                )}
                <Link to={entityPath(b.entity_type, b.entity_id)}>{b.name}</Link>
                {(b.referent || b.status !== "validated") && <span className="font-normal">· {t(b.referent ? "joinGuild.badges.referent" : `joinGuild.badges.${b.status}`)}</span>}
              </Badge>
            </li>
          ))}
        </ul>
      )}
      {canAsk && (open ? (
        <div className="space-y-3 rounded-xl border border-border bg-card p-4">
          <EntityPicker guildId={guildId} value={entity} onChange={setEntity} kinds={open.kinds} />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={!entity || busy} onClick={ask}>{busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}{t("joinGuild.badges.ask")}</Button>
            <Button size="sm" variant="ghost" onClick={() => { setOpen(null); setEntity(null); }}>{t("joinGuild.back")}</Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {guildCategories.length
            ? guildCategories.map((c) => (
              <Button key={c.id} size="sm" variant="outline" className="gap-1.5" onClick={() => setOpen({ kinds: c.natures })}>
                <Plus className="h-3.5 w-3.5" />
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: c.color }} aria-hidden />
                {c.natures.length === 1 && c.natures[0] === "lieu" ? t("joinGuild.badges.addPlace") : t("joinGuild.badges.addIn", { category: c.name })}
              </Button>
            ))
            : <Button size="sm" variant="outline" onClick={() => setOpen({})}>{t("joinGuild.badges.add")}</Button>}
        </div>
      ))}
      <div className="space-y-2">
        <h3 className="text-sm font-medium">{t("joinGuild.territories.title")}</h3>
        {territories.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {territories.map((x) => (
              <li key={x.id}>
                <Badge variant="outline" className="gap-1.5 font-normal">
                  <MapPin className="h-3 w-3" aria-hidden />{x.name}
                  <button type="button" className="text-muted-foreground hover:text-foreground" aria-label={t("joinGuild.territory.remove")} onClick={() => removeTerritory(x.id)}><X className="h-3 w-3" /></button>
                </Badge>
              </li>
            ))}
          </ul>
        )}
        {addingTerritory ? (
          <div className="space-y-2 rounded-xl border border-border bg-card p-4">
            <TerritoryPick id="my-territory" label={t("joinGuild.territories.pick")} value={null} onChange={addTerritory} />
            <Button size="sm" variant="ghost" onClick={() => setAddingTerritory(false)}>{t("joinGuild.back")}</Button>
          </div>
        ) : (
          <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setAddingTerritory(true)}>
            <Plus className="h-3.5 w-3.5" /><MapPin className="h-3.5 w-3.5" />{t("joinGuild.territories.add")}
          </Button>
        )}
      </div>
    </section>
  );
}
