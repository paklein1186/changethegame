import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TerritoryPick, type PickedTerritory } from "@/components/join/TerritoryPick";
import { useAffiliationCategories } from "@/hooks/useAffiliationCategories";
import { useDebounce } from "@/hooks/useDebounce";
import { supabase } from "@/integrations/supabase/client";
import { acceptedKinds } from "@/lib/guildBadges";
import { ENTITY_KINDS, ORGANISATION_KINDS, type EntityKind, type JoinEntity } from "@/lib/joinGuild";
import { cn } from "@/lib/utils";

type Found = JoinEntity & { logo_url: string | null; town: string | null; same: boolean };
const db = supabase as any; // fonctions de l'étape 4, absentes des types générés

/**
 * L'entité que la personne représente : on cherche d'abord parmi les guildes, lieux et organisations, on crée seulement
 * si rien ne correspond. `forOrder` : on commande pour elle, la liste signale celles qui ont déjà une adhésion ou un référent.
 * Les natures que la guilde ne range dans aucune catégorie de badges ne sont ni choisies ni créées (la base refuse aussi).
 */
export function EntityPicker({ guildId, value, onChange, forOrder = false, kinds }: {
  guildId: string; value: JoinEntity | null; onChange: (e: JoinEntity | null) => void; forOrder?: boolean;
  /** Natures proposées à la création (une catégorie de badges) ; la recherche garde toutes celles de la guilde. */
  kinds?: EntityKind[];
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const uid = useId(); // deux sélecteurs peuvent être affichés ensemble
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [kind, setKind] = useState<EntityKind | "">("");
  const [website, setWebsite] = useState("");
  const [number, setNumber] = useState("");
  const [territory, setTerritory] = useState<PickedTerritory | null>(null);
  const [duplicate, setDuplicate] = useState<"same" | "number" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { data: categories } = useAffiliationCategories(guildId);
  const accepted = acceptedKinds(categories);
  // Une entité qui a déjà des sièges peut en reprendre, même si la guilde a changé ses catégories depuis.
  const refused = (f: Found) => !!accepted && !!f.kind && !accepted.includes(f.kind) && !(forOrder && f.has_seats);

  const query = useDebounce(JSON.stringify([name.trim(), creating ? website.trim() : "", creating ? number.trim() : ""]), 300);
  const { data: found = [], isFetching, isError } = useQuery({
    queryKey: ["join-entity-search", guildId, query],
    enabled: !value && JSON.parse(query)[0].length >= 2,
    queryFn: async (): Promise<Found[]> => {
      const [p_name, p_website, p_number] = JSON.parse(query);
      const { data, error: err } = await db.rpc("search_join_entities", { p_guild_id: guildId, p_name, p_website: p_website || null, p_number: p_number || null });
      if (err) throw err;
      return (data ?? []) as Found[];
    },
  });

  const create = async (confirmNew: boolean) => {
    setBusy(true);
    setError(null);
    const { data, error: err } = await db.rpc("create_join_entity", {
      p_guild_id: guildId, p_confirm_new: confirmNew,
      p_new: { kind, name: name.trim(), website: website.trim(), registration_number: number.trim(), territory_id: territory?.id ?? "" },
    });
    setBusy(false);
    if (err) { setError(t(`joinGuild.entity.errors.${err.message}`, { defaultValue: t("joinGuild.entity.errors.other") })); return; }
    if (data.status === "duplicate") { setDuplicate(data.same_number ? "number" : "same"); return; }
    qc.invalidateQueries({ queryKey: ["join-entity-search"] });
    onChange({ entity_type: data.entity_type, id: data.entity_id, name: data.name, kind: data.kind, is_mine: true, can_order: true, has_seats: false });
  };
  const change = (set: (v: string) => void) => (e: React.ChangeEvent<HTMLInputElement>) => { set(e.target.value); setDuplicate(null); setError(null); };

  if (value) {
    return (
      <div className="space-y-3">
        <div className="flex items-center gap-3 rounded-md border border-primary bg-primary/5 p-3 text-sm">
          <Building2 className="h-4 w-4 shrink-0 text-primary" />
          <span className="min-w-0 flex-1">
            <span className="block break-words font-medium">{value.name}</span>
            {value.kind && <span className="block text-xs text-muted-foreground">{t(`joinGuild.kinds.${value.kind}`)}</span>}
          </span>
          <Button type="button" size="sm" variant="ghost" onClick={() => onChange(null)}>{t("joinGuild.entity.change")}</Button>
        </div>
        <MissingDetails key={value.id} guildId={guildId} entity={value} />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <Label htmlFor={`${uid}-name`}>{t("joinGuild.entity.name")}</Label>
        <Input id={`${uid}-name`} value={name} onChange={change(setName)} maxLength={150} autoComplete="off" placeholder={t("joinGuild.entity.placeholder")} />
      </div>
      {duplicate && <p className="text-sm" role="alert">{t(duplicate === "number" ? "joinGuild.entity.sameNumber" : "joinGuild.entity.duplicate")}</p>}
      {isError && <p className="text-sm text-destructive" role="alert">{t("joinGuild.entity.errors.search")}</p>}
      {found.length > 0 && name.trim().length >= 2 && (
        <ul className="divide-y divide-border rounded-md border border-border" aria-label={t("joinGuild.entity.results")}>
          {found.map((f) => {
            return (
              <li key={f.id}>
                <button type="button" disabled={refused(f)} onClick={() => { onChange(f); setDuplicate(null); setCreating(false); setError(null); }}
                  className={cn("flex w-full items-center gap-3 p-2.5 text-left text-sm transition-colors hover:bg-muted/50 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-transparent", f.same && "bg-primary/5")}>
                  {f.logo_url ? <img src={f.logo_url} alt="" className="h-8 w-8 shrink-0 rounded object-cover" /> : <Building2 className="h-5 w-5 shrink-0 text-muted-foreground" />}
                  <span className="min-w-0 flex-1">
                    <span className="block break-words font-medium">{f.name}</span>
                    <span className="block text-xs text-muted-foreground">{[f.kind && t(`joinGuild.kinds.${f.kind}`), f.town, f.is_mine && t("joinGuild.entity.mine")].filter(Boolean).join(" · ")}</span>
                    {refused(f) ? <span className="block text-xs">{t("joinGuild.entity.notAccepted", { kind: t(`joinGuild.kinds.${f.kind}`) })}</span>
                      : forOrder && (f.has_seats || !f.can_order) && <span className="block text-xs">{t(f.has_seats ? "joinGuild.entity.hasSeats" : "joinGuild.entity.hasReferent")}</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {name.trim().length >= 2 && !isFetching && !isError && !creating && (
        <Button type="button" variant="outline" size="sm" className="h-auto whitespace-normal py-2 text-left" onClick={() => setCreating(true)}>
          <Plus className="mr-1.5 h-4 w-4 shrink-0" />{t("joinGuild.entity.create", { name: name.trim() })}
        </Button>
      )}
      {creating && (
        <div className="space-y-3 rounded-md border border-border p-3">
          <KindSelect id={`${uid}-kind`} value={kind} onChange={setKind} kinds={kinds?.length ? kinds : accepted ?? ENTITY_KINDS} />
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={`${uid}-site`} className="text-xs">{t("joinGuild.entity.website")}</Label>
              <Input id={`${uid}-site`} value={website} onChange={change(setWebsite)} maxLength={300} autoComplete="url" />
            </div>
            {kind && ORGANISATION_KINDS.includes(kind) && (
              <div className="space-y-1.5">
                <Label htmlFor={`${uid}-number`} className="text-xs">{t("joinGuild.entity.number")}</Label>
                <Input id={`${uid}-number`} value={number} onChange={change(setNumber)} maxLength={40} autoComplete="off" />
              </div>
            )}
          </div>
          <TerritoryPick id={`${uid}-territory`} value={territory} onChange={setTerritory} />
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" disabled={busy || !kind || name.trim().length < 2} onClick={() => create(false)}>{busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}{t("joinGuild.entity.add")}</Button>
            {duplicate === "same" && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => create(true)}>{t("joinGuild.entity.confirmNew")}</Button>}
          </div>
        </div>
      )}
    </div>
  );
}

function KindSelect({ id, value, onChange, kinds }: { id: string; value: EntityKind | ""; onChange: (k: EntityKind | "") => void; kinds: readonly EntityKind[] }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs">{t("joinGuild.entity.kind")}</Label>
      <select id={id} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={value} onChange={(e) => onChange(e.target.value as EntityKind | "")}>
        <option value="">{t("joinGuild.entity.chooseKind")}</option>
        {kinds.map((k) => <option key={k} value={k}>{t(`joinGuild.kinds.${k}`)}</option>)}
      </select>
    </div>
  );
}

/** Fiche sans nature précise ou sans territoire : son responsable la complète, toute autre personne propose. Facultatif. */
function MissingDetails({ guildId, entity }: { guildId: string; entity: JoinEntity }) {
  const { t } = useTranslation();
  const uid = useId();
  const [territory, setTerritory] = useState<PickedTerritory | null>(null);
  const [kind, setKind] = useState<EntityKind | "">("");
  const [state, setState] = useState<"idle" | "busy" | "saved" | "pending" | "known" | "error">("idle");
  const { data: missing } = useQuery({
    queryKey: ["join-entity-missing", entity.entity_type, entity.id],
    queryFn: async () => {
      const { data } = await db.rpc("entity_missing", { p_entity_type: entity.entity_type, p_entity_id: entity.id });
      return ((Array.isArray(data) ? data[0] : data) ?? null) as { territory: boolean; kind: boolean } | null;
    },
  });
  if (state === "saved" || state === "pending" || state === "known") return <p className="text-xs text-muted-foreground" role="status">{t(`joinGuild.missing.${state}`)}</p>;
  if (!missing?.territory && !missing?.kind) return null;
  const send = async () => {
    setState("busy");
    const { data, error } = await db.rpc("suggest_entity_details", { p_guild_id: guildId, p_entity_type: entity.entity_type, p_entity_id: entity.id, p_territory_id: territory?.id ?? null, p_kind: kind || null });
    setState(error ? "error" : data);
  };
  return (
    <details className="rounded-md border border-border p-3 text-sm">
      <summary className="cursor-pointer">{t("joinGuild.missing.title")}</summary>
      <div className="mt-3 space-y-3">
        {missing.kind && <KindSelect id={`${uid}-kind`} value={kind} onChange={setKind} kinds={ORGANISATION_KINDS.filter((k) => k !== "autre")} />}
        {missing.territory && <TerritoryPick id={`${uid}-territory`} value={territory} onChange={setTerritory} />}
        {state === "error" && <p className="text-sm text-destructive" role="alert">{t("joinGuild.entity.errors.other")}</p>}
        <Button type="button" size="sm" variant="outline" disabled={state === "busy" || (!territory && !kind)} onClick={send}>{t(entity.is_mine ? "joinGuild.missing.save" : "joinGuild.missing.suggest")}</Button>
      </div>
    </details>
  );
}
