import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Loader2, MapPin, Plus, X } from "lucide-react";
import { AddTerritoryDialog } from "@/components/AddTerritoryDialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useDebounce } from "@/hooks/useDebounce";
import { supabase } from "@/integrations/supabase/client";
import { isTerritorialActor, packEntityType, TERRITORY_SCALES, type TerritoryScale } from "@/lib/joinGuild";
import type { PackType } from "@/lib/membershipPacks";
import { searchPattern } from "@/lib/searchText";
import { cn } from "@/lib/utils";

interface Found { id: string; name: string; logo_url: string | null; website_url: string | null; town: string | null; same: boolean; has_responsible: boolean; is_mine: boolean }
export interface SavedPackEntity { territory_id: string | null; territory_name: string | null; territory_scale: TerritoryScale | null; show_support: boolean; entity_id: string; entity_name: string }

/**
 * Le lieu ou l'organisation d'un pack : on cherche d'abord, on crée seulement si rien ne correspond.
 * Les règles (doublons, réclamation, territoire obligatoire) sont appliquées par save_pack_entity.
 */
export function PackEntityForm({ guildId, plan, initial, submitLabel, onSaved }: {
  guildId: string;
  plan: { code: string; pack_type: PackType };
  initial?: SavedPackEntity | null;
  submitLabel: string;
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const db = supabase as any; // fonctions de l'étape 4, absentes des types générés
  const type = packEntityType(plan.pack_type)!;
  const actor = isTerritorialActor(plan.pack_type);
  const kind = type === "GUILD" ? "place" : "organisation";

  const [name, setName] = useState("");
  const [chosen, setChosen] = useState<Pick<Found, "id" | "name" | "is_mine" | "has_responsible"> | null>(
    initial ? { id: initial.entity_id, name: initial.entity_name, is_mine: true, has_responsible: true } : null);
  const [creating, setCreating] = useState(false);
  const [website, setWebsite] = useState("");
  const [number, setNumber] = useState("");
  const [duplicate, setDuplicate] = useState(false);
  const [territory, setTerritory] = useState<{ id: string; name: string } | null>(
    initial?.territory_id ? { id: initial.territory_id, name: initial.territory_name ?? "" } : null);
  const [territorySearch, setTerritorySearch] = useState("");
  const [scale, setScale] = useState<TerritoryScale | "">(initial?.territory_scale ?? "");
  const [support, setSupport] = useState(initial?.show_support ?? false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const query = useDebounce(JSON.stringify([name.trim(), creating ? website.trim() : "", creating ? number.trim() : ""]), 300);
  const { data: found = [], isFetching } = useQuery({
    queryKey: ["pack-entity-search", type, query],
    enabled: !chosen && JSON.parse(query)[0].length >= 2,
    queryFn: async (): Promise<Found[]> => {
      const [p_name, p_website, p_number] = JSON.parse(query);
      const { data, error: err } = await db.rpc("search_pack_entities", { p_entity_type: type, p_name, p_website: p_website || null, p_number: p_number || null });
      if (err) throw err;
      return (data ?? []) as Found[];
    },
  });

  const territoryTerm = useDebounce(territorySearch.trim(), 300);
  const { data: territories = [] } = useQuery({
    queryKey: ["join-territories", territoryTerm],
    enabled: !territory && territoryTerm.length >= 2,
    queryFn: async () => {
      const { data } = await (db.from("territories").select("id, name, level")).filter("name", "imatch", searchPattern(territoryTerm)).eq("is_deleted", false).order("name").limit(8);
      return (data ?? []) as { id: string; name: string; level: string }[];
    },
  });

  const ready = (chosen || (creating && name.trim().length >= 2)) && (!actor || (territory && scale));

  const save = async (confirmNew: boolean) => {
    setBusy(true);
    setError(null);
    const { data, error: err } = await db.rpc("save_pack_entity", {
      p_guild_id: guildId, p_plan_code: plan.code,
      p_entity_id: chosen?.id ?? null,
      p_new: chosen ? null : { name: name.trim(), website: website.trim(), registration_number: number.trim() },
      p_territory_id: territory?.id ?? null, p_territory_scale: actor ? scale || null : null,
      p_show_support: actor && support, p_confirm_new: confirmNew,
    });
    setBusy(false);
    if (err) {
      setError(t(`joinGuild.entity.errors.${err.message}`, { defaultValue: t("joinGuild.entity.errors.other") }));
      return;
    }
    if (data?.status === "duplicate") {
      // Déjà confirmé et toujours refusé : même numéro d'entreprise, c'est la même organisation.
      if (confirmNew) setError(t("joinGuild.entity.sameNumber"));
      setDuplicate(!confirmNew);
      return;
    }
    qc.invalidateQueries({ queryKey: ["pack-entity-search"] });
    onSaved();
  };

  const change = (set: (v: string) => void) => (e: React.ChangeEvent<HTMLInputElement>) => { set(e.target.value); setDuplicate(false); setError(null); };

  return (
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); if (ready && !busy) save(false); }}>
      <div className="space-y-2">
        <Label htmlFor="pack-entity-name">{t(`joinGuild.entity.${kind}`)}</Label>
        {chosen ? (
          <div className="flex items-center gap-3 rounded-md border border-primary bg-primary/5 p-3 text-sm">
            <Building2 className="h-4 w-4 shrink-0 text-primary" />
            <span className="min-w-0 flex-1">
              <span className="block font-medium break-words">{chosen.name}</span>
              {!chosen.is_mine && <span className="block text-xs text-muted-foreground">{t(chosen.has_responsible ? "joinGuild.entity.willJoin" : "joinGuild.entity.willClaim")}</span>}
            </span>
            <Button type="button" size="sm" variant="ghost" onClick={() => setChosen(null)}>{t("joinGuild.entity.change")}</Button>
          </div>
        ) : (
          <>
            <Input id="pack-entity-name" value={name} onChange={change(setName)} maxLength={150} autoComplete="off" placeholder={t(`joinGuild.entity.${kind}Placeholder`)} />
            {duplicate && <p className="text-sm" role="alert">{t("joinGuild.entity.duplicate")}</p>}
            {found.length > 0 && name.trim().length >= 2 && (
              <ul className="divide-y divide-border rounded-md border border-border" aria-label={t("joinGuild.entity.results")}>
                {found.map((f) => (
                  <li key={f.id}>
                    <button type="button" onClick={() => { setChosen(f); setDuplicate(false); setCreating(false); setError(null); }}
                      className={cn("flex w-full items-center gap-3 p-2.5 text-left text-sm transition-colors hover:bg-muted/50", f.same && "bg-primary/5")}>
                      {f.logo_url ? <img src={f.logo_url} alt="" className="h-8 w-8 shrink-0 rounded object-cover" /> : <Building2 className="h-5 w-5 shrink-0 text-muted-foreground" />}
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium break-words">{f.name}</span>
                        <span className="block text-xs text-muted-foreground">
                          {[f.town, f.is_mine ? t("joinGuild.entity.mine") : t(f.has_responsible ? "joinGuild.entity.hasResponsible" : "joinGuild.entity.noResponsible")].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {name.trim().length >= 2 && !isFetching && !creating && (
              <Button type="button" variant="outline" size="sm" className="h-auto whitespace-normal py-2 text-left" onClick={() => setCreating(true)}>
                <Plus className="mr-1.5 h-4 w-4 shrink-0" />{t(`joinGuild.entity.create.${kind}`, { name: name.trim() })}
              </Button>
            )}
            {creating && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="pack-entity-site" className="text-xs">{t("joinGuild.entity.website")}</Label>
                  <Input id="pack-entity-site" value={website} onChange={change(setWebsite)} maxLength={300} autoComplete="url" />
                </div>
                {type === "COMPANY" && (
                  <div className="space-y-1">
                    <Label htmlFor="pack-entity-number" className="text-xs">{t("joinGuild.entity.number")}</Label>
                    <Input id="pack-entity-number" value={number} onChange={change(setNumber)} maxLength={40} autoComplete="off" />
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {(actor || creating) && (
        <div className="space-y-2">
          <Label htmlFor="pack-territory">{t(actor ? "joinGuild.territory.actor" : "joinGuild.territory.optional")}</Label>
          {territory ? (
            <div className="flex items-center gap-2 text-sm">
              <MapPin className="h-4 w-4 text-primary" /><span className="font-medium">{territory.name}</span>
              <Button type="button" size="icon" variant="ghost" className="h-7 w-7" aria-label={t("joinGuild.territory.remove")} onClick={() => setTerritory(null)}><X className="h-3.5 w-3.5" /></Button>
            </div>
          ) : (
            <>
              <Input id="pack-territory" value={territorySearch} onChange={(e) => setTerritorySearch(e.target.value)} autoComplete="off" placeholder={t("joinGuild.territory.search")} />
              {territoryTerm.length >= 2 && (
                <div className="flex flex-wrap gap-1.5">
                  {territories.map((x) => <Button key={x.id} type="button" size="sm" variant="outline" onClick={() => setTerritory(x)}>{x.name}</Button>)}
                  <AddTerritoryDialog onCreated={async (id) => {
                    const { data } = await supabase.from("territories").select("id, name").eq("id", id).maybeSingle();
                    if (data) setTerritory(data);
                  }} />
                </div>
              )}
            </>
          )}
          {actor && (
            <fieldset className="space-y-1.5">
              <legend className="text-xs text-muted-foreground">{t("joinGuild.territory.scale")}</legend>
              <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                {TERRITORY_SCALES.map((s) => (
                  <label key={s} className="flex cursor-pointer items-center gap-1.5 text-sm">
                    <input type="radio" name="territory-scale" className="accent-[hsl(var(--primary))]" checked={scale === s} onChange={() => setScale(s)} />
                    {t(`joinGuild.territory.scales.${s}`)}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
        </div>
      )}

      {actor && (
        <label className="flex cursor-pointer items-start gap-2.5 text-sm">
          <Checkbox className="mt-0.5" checked={support} onCheckedChange={(v) => setSupport(v === true)} />
          <span>{t("joinGuild.entity.support")}</span>
        </label>
      )}

      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={!ready || busy}>{busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}{submitLabel}</Button>
        {duplicate && <Button type="button" variant="outline" disabled={busy} onClick={() => save(true)}>{t("joinGuild.entity.confirmNew")}</Button>}
      </div>
    </form>
  );
}
