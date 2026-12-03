import { useEffect, useId, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { affiliationCategoriesKey, useAffiliationCategories } from "@/hooks/useAffiliationCategories";
import { supabase } from "@/integrations/supabase/client";
import {
  BADGE_FAMILIES, badgePatch, badgesByFamily, categoryProblems, unrankedKinds,
  type AffiliationCategory, type BadgeDuration, type BadgeFamily, type GuildBadge,
} from "@/lib/guildBadges";
import { ENTITY_KINDS, type EntityKind } from "@/lib/joinGuild";
import { cn } from "@/lib/utils";
import { RoleRequestsToDecide } from "@/components/guild/RoleRequestsToDecide";

const db = supabase as any; // colonnes et fonctions de l'étape 8, absentes des types générés
const COLORS = ["#64748b", "#0f766e", "#0ea5e9", "#6366f1", "#8b5cf6", "#ec4899", "#ef4444", "#f97316", "#f59e0b", "#22c55e"];
// Rôles qui ne donnent pas de niveau (le créateur de la guilde).
const SYMBOLIC = new Set(["source"]);
const COLUMNS = "id, code, name, color, is_default, sort_order, level, requires_dues, family, how_obtained, validated_by, opens, duration, duration_months, requestable";

/**
 * Réglages → Accès → Badges. Ce que la guilde décerne (statut, cartes d'accès, fonctions), décrit comme dans le Handbook,
 * et les catégories de ses badges d'appartenance. L'attribution aux membres reste juste en dessous (EntityRolesManager).
 */
export function GuildBadgesSettings({ guildId }: { guildId: string }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [editing, setEditing] = useState<GuildBadge | "new" | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["guild-badges", guildId],
    queryFn: async () => {
      const { data: roles, error } = await db.from("entity_roles").select(COLUMNS).eq("entity_type", "guild").eq("entity_id", guildId).order("sort_order");
      if (error) throw error;
      const ids = (roles ?? []).map((r: GuildBadge) => r.id);
      const { data: held } = ids.length ? await db.from("entity_member_roles").select("entity_role_id").in("entity_role_id", ids) : { data: [] };
      const count = new Map<string, number>();
      for (const h of held ?? []) count.set(h.entity_role_id, (count.get(h.entity_role_id) ?? 0) + 1);
      return { badges: (roles ?? []) as GuildBadge[], count };
    },
  });
  const badges = data?.badges ?? [];

  const refresh = () => {
    for (const key of [["guild-badges", guildId], ["entity-roles", "guild", guildId], ["guild-config-levels", guildId], ["guild-membranes", guildId]]) {
      qc.invalidateQueries({ queryKey: key });
    }
  };

  return (
    <div className="space-y-10">
      <RoleRequestsToDecide guildId={guildId} onDecided={refresh} />
      <section className="space-y-4" aria-labelledby="badges-title">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-prose space-y-1">
            <h2 id="badges-title" className="text-base font-semibold">{t("guildBadges.title")}</h2>
            <p className="text-sm text-muted-foreground">{t("guildBadges.hint")}</p>
          </div>
          <Button size="sm" variant="outline" onClick={() => setEditing("new")}><Plus className="mr-1 h-4 w-4" />{t("guildBadges.add")}</Button>
        </header>
        {isLoading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-label={t("guildBadges.loading")} />}
        {badgesByFamily(badges).map((group) => (
          <div key={group.family ?? "none"} className="space-y-2">
            <div>
              <h3 className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{t(`guildBadges.families.${group.family ?? "none"}`)}</h3>
              <p className="text-xs text-muted-foreground">{t(`guildBadges.familyHints.${group.family ?? "none"}`)}</p>
            </div>
            <ul className="divide-y divide-border rounded-lg border border-border">
              {group.badges.map((b) => (
                <li key={b.id}>
                  <button type="button" onClick={() => setEditing(b)} className="flex w-full items-start gap-3 p-3 text-left transition-colors hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none">
                    <span className="mt-1 h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: b.color ?? "#64748b" }} aria-hidden />
                    <span className="min-w-0 flex-1 space-y-1">
                      <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                        <span className="text-sm font-medium">{b.name}</span>
                        <span className="flex flex-wrap gap-1 text-[11px]">
                          {b.level != null && !SYMBOLIC.has(b.code ?? "") && <Chip>N{b.level}</Chip>}
                          {b.requires_dues && <Chip>{t("guildBadges.dues")}</Chip>}
                          {b.requestable && <Chip>{t("guildBadges.requestableShort")}</Chip>}
                          {b.duration !== "none" && <Chip>{b.duration === "months" ? t("guildBadges.months", { count: b.duration_months ?? 0 }) : t("guildBadges.onAssignShort")}</Chip>}
                          <Chip muted>{t("guildBadges.held", { count: data?.count.get(b.id) ?? 0 })}</Chip>
                        </span>
                      </span>
                      <span className={cn("block text-xs", b.opens ? "text-muted-foreground" : "italic text-muted-foreground/70")}>{b.opens || t("guildBadges.noOpens")}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>

      <AffiliationCategories guildId={guildId} />

      {editing && (
        <BadgeDialog guildId={guildId} badge={editing === "new" ? null : editing} held={editing === "new" ? 0 : data?.count.get(editing.id) ?? 0}
          nextSort={Math.max(0, ...badges.map((b) => b.sort_order)) + 1}
          onClose={() => setEditing(null)} onSaved={() => { setEditing(null); refresh(); }} />
      )}
    </div>
  );
}

function Chip({ children, muted = false }: { children: React.ReactNode; muted?: boolean }) {
  return <span className={cn("rounded-full border px-2 py-0.5 tabular-nums", muted ? "border-transparent text-muted-foreground" : "border-border bg-muted/40")}>{children}</span>;
}

const EMPTY: Omit<GuildBadge, "id" | "code" | "is_default" | "sort_order"> = {
  name: "", color: COLORS[3], level: null, requires_dues: false, family: null,
  how_obtained: null, validated_by: null, opens: null, duration: "none", duration_months: null, requestable: false,
};

function BadgeDialog({ guildId, badge, held, nextSort, onClose, onSaved }: {
  guildId: string; badge: GuildBadge | null; held: number; nextSort: number; onClose: () => void; onSaved: () => void;
}) {
  const { t } = useTranslation();
  const uid = useId();
  const [form, setForm] = useState(() => ({ ...EMPTY, ...(badge ?? {}) }));
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((f) => ({ ...f, [key]: value }));
  const symbolic = !!badge && (badge.is_default || SYMBOLIC.has(badge.code ?? ""));
  // Les badges du catalogue suivent le modèle de la guilde pour la cotisation (Réglages → Accès → Modèle).
  const duesFixed = !!badge?.code;

  const save = async () => {
    setBusy(true);
    const patch = badgePatch(form);
    const { error } = badge
      ? await db.from("entity_roles").update(patch).eq("id", badge.id)
      : await db.from("entity_roles").insert({ ...patch, entity_type: "guild", entity_id: guildId, is_default: false, sort_order: nextSort });
    setBusy(false);
    if (error) { toast.error(t("guildBadges.saveFailed"), { description: error.message }); return; }
    toast.success(t("guildBadges.saved"));
    onSaved();
  };
  const remove = async () => {
    setBusy(true);
    const { error } = await db.from("entity_roles").delete().eq("id", badge!.id);
    setBusy(false);
    if (error) { toast.error(t("guildBadges.deleteFailed"), { description: error.message }); return; }
    toast.success(t("guildBadges.deleted"));
    onSaved();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{badge ? t("guildBadges.editTitle", { name: badge.name }) : t("guildBadges.newTitle")}</DialogTitle>
          <DialogDescription>{t("guildBadges.dialogHint")}</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (form.name.trim()) save(); }}>
          <div className="space-y-1.5">
            <Label htmlFor={`${uid}-name`}>{t("guildBadges.fields.name")}</Label>
            <Input id={`${uid}-name`} value={form.name} maxLength={60} required onChange={(e) => set("name", e.target.value)} />
          </div>
          <fieldset className="space-y-1.5">
            <legend className="text-sm font-medium">{t("guildBadges.fields.color")}</legend>
            <div className="flex flex-wrap gap-1.5">
              {COLORS.map((c) => (
                <button key={c} type="button" onClick={() => set("color", c)} aria-label={c} aria-pressed={form.color === c}
                  className={cn("h-6 w-6 rounded-full border-2 transition-transform", form.color === c ? "scale-110 border-foreground" : "border-transparent")} style={{ backgroundColor: c }} />
              ))}
              <label className={cn("relative h-6 w-6 cursor-pointer rounded-full border-2", form.color && !COLORS.includes(form.color) ? "scale-110 border-foreground" : "border-dashed border-border")}
                style={form.color && !COLORS.includes(form.color) ? { backgroundColor: form.color } : undefined}>
                <span className="sr-only">{t("guildBadges.fields.otherColor")}</span>
                <input type="color" value={form.color ?? "#64748b"} onChange={(e) => set("color", e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
              </label>
            </div>
          </fieldset>
          <div className="space-y-1.5">
            <Label htmlFor={`${uid}-family`}>{t("guildBadges.fields.family")}</Label>
            <select id={`${uid}-family`} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={form.family ?? ""}
              onChange={(e) => set("family", (e.target.value || null) as BadgeFamily | null)}>
              <option value="">{t("guildBadges.families.none")}</option>
              {BADGE_FAMILIES.map((f) => <option key={f} value={f}>{t(`guildBadges.families.${f}`)}</option>)}
            </select>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={`${uid}-how`}>{t("guildBadges.fields.howObtained")}</Label>
              <Input id={`${uid}-how`} value={form.how_obtained ?? ""} maxLength={160} placeholder={t("guildBadges.placeholders.howObtained")} onChange={(e) => set("how_obtained", e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${uid}-who`}>{t("guildBadges.fields.validatedBy")}</Label>
              <Input id={`${uid}-who`} value={form.validated_by ?? ""} maxLength={120} placeholder={t("guildBadges.placeholders.validatedBy")} onChange={(e) => set("validated_by", e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${uid}-opens`}>{t("guildBadges.fields.opens")}</Label>
            <Textarea id={`${uid}-opens`} value={form.opens ?? ""} maxLength={300} rows={2} placeholder={t("guildBadges.placeholders.opens")} onChange={(e) => set("opens", e.target.value)} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={`${uid}-level`}>{t("guildBadges.fields.level")}</Label>
              <select id={`${uid}-level`} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm disabled:opacity-60" disabled={symbolic}
                value={form.level ?? ""} onChange={(e) => set("level", e.target.value ? Number(e.target.value) : null)}>
                <option value="">{t(symbolic ? "guildModel.symbolic" : "guildModel.noLevel")}</option>
                {[1, 2, 3].map((n) => <option key={n} value={n}>N{n}</option>)}
              </select>
            </div>
            <label className="flex items-start gap-2 self-end pb-2 text-sm">
              <input type="checkbox" className="mt-0.5" checked={form.requires_dues} disabled={duesFixed || symbolic} onChange={(e) => set("requires_dues", e.target.checked)} />
              <span>{t("guildBadges.fields.dues")}{duesFixed && <span className="block text-xs text-muted-foreground">{t("guildBadges.duesFixed")}</span>}</span>
            </label>
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5" checked={form.requestable} disabled={symbolic} onChange={(e) => set("requestable", e.target.checked)} />
            <span>{t("guildBadges.fields.requestable")}<span className="block text-xs text-muted-foreground">{t("guildBadges.requestableHint")}</span></span>
          </label>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">{t("guildBadges.fields.duration")}</legend>
            {(["none", "months", "on_assign"] as BadgeDuration[]).map((d) => (
              <label key={d} className="flex flex-wrap items-center gap-2 text-sm">
                <input type="radio" name={`${uid}-duration`} checked={form.duration === d}
                  onChange={() => setForm((f) => ({ ...f, duration: d, duration_months: d === "months" ? f.duration_months ?? 12 : null }))} />
                {t(`guildBadges.durations.${d}`)}
                {d === "months" && form.duration === "months" && (
                  <Input type="number" min={1} max={60} className="h-8 w-20" aria-label={t("guildBadges.fields.months")} value={form.duration_months ?? 12}
                    onChange={(e) => set("duration_months", Number(e.target.value))} />
                )}
              </label>
            ))}
          </fieldset>
          <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-between">
            {badge && !badge.is_default ? (
              confirmDelete ? (
                <Button type="button" variant="destructive" size="sm" disabled={busy} onClick={remove}>{t("guildBadges.confirmDelete", { count: held })}</Button>
              ) : (
                <Button type="button" variant="ghost" size="sm" className="text-destructive" onClick={() => setConfirmDelete(true)}><Trash2 className="mr-1 h-4 w-4" />{t("guildBadges.delete")}</Button>
              )
            ) : <span />}
            <div className="flex gap-2">
              <Button type="button" variant="outline" size="sm" onClick={onClose}>{t("guildBadges.cancel")}</Button>
              <Button type="submit" size="sm" disabled={busy || !form.name.trim()}>{busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}{t("guildBadges.save")}</Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type Draft = AffiliationCategory & { key: string };
// L'identifiant naît ici : après l'enregistrement, le brouillon et la base coïncident sans rechargement.
const newId = () => crypto.randomUUID();

/** Catégories des badges d'appartenance : chaque nature d'entité dans une seule catégorie. Aucun niveau d'accès. */
function AffiliationCategories({ guildId }: { guildId: string }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data: saved, isLoading } = useAffiliationCategories(guildId);
  const [draft, setDraft] = useState<Draft[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);

  useEffect(() => { if (saved && draft === null) setDraft(saved.map((c) => ({ ...c, key: c.id }))); }, [saved, draft]);
  const list = draft ?? [];
  const dirty = useMemo(() => JSON.stringify((saved ?? []).map(({ id, name, color, natures }) => ({ id, name, color, natures })))
    !== JSON.stringify(list.map(({ id, name, color, natures }) => ({ id, name, color, natures }))), [saved, list]);
  const problems = categoryProblems(list);
  const owner = new Map<EntityKind, number>();
  list.forEach((c, i) => c.natures.forEach((n) => owner.has(n) || owner.set(n, i)));
  const unranked = unrankedKinds(list);

  const update = (i: number, patch: Partial<Draft>) => setDraft(list.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  const toggle = (i: number, k: EntityKind) => {
    const c = list[i];
    update(i, { natures: c.natures.includes(k) ? c.natures.filter((n) => n !== k) : ENTITY_KINDS.filter((n) => n === k || c.natures.includes(n)) });
  };
  const addCategory = () => {
    const id = newId();
    setDraft([...list, { id, key: id, name: "", color: COLORS[(list.length + 1) % COLORS.length], natures: [] }]);
  };
  const save = async () => {
    setTried(true);
    if (problems.length) return;
    setBusy(true);
    const { error } = await db.rpc("save_affiliation_categories", {
      p_guild_id: guildId, p_categories: list.map(({ id, name, color, natures }) => ({ id: id ?? null, name: name.trim(), color, natures })),
    });
    setBusy(false);
    if (error) { toast.error(t("guildBadges.categories.saveFailed"), { description: error.message === "nature_twice" ? t("guildBadges.categories.problems.twice") : error.message }); return; }
    toast.success(t("guildBadges.categories.saved"));
    setTried(false);
    qc.invalidateQueries({ queryKey: affiliationCategoriesKey(guildId) });
  };

  return (
    <section className="space-y-4" aria-labelledby="affiliation-title">
      <header className="max-w-prose space-y-1">
        <h2 id="affiliation-title" className="text-base font-semibold">{t("guildBadges.categories.title")}</h2>
        <p className="text-sm text-muted-foreground">{t("guildBadges.categories.hint")}</p>
      </header>
      {isLoading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-label={t("guildBadges.loading")} />}
      <ul className="space-y-3">
        {list.map((c, i) => {
          const mine = problems.filter((p) => p.index === i);
          return (
            <li key={c.key} className="space-y-3 rounded-lg border border-border p-3">
              <div className="flex items-center gap-2">
                <label className="relative h-7 w-7 shrink-0 cursor-pointer rounded-full border border-border" style={{ backgroundColor: c.color }}>
                  <span className="sr-only">{t("guildBadges.fields.color")}</span>
                  <input type="color" value={c.color} onChange={(e) => update(i, { color: e.target.value })} className="absolute inset-0 cursor-pointer opacity-0" />
                </label>
                <Input value={c.name} maxLength={60} aria-label={t("guildBadges.categories.name")} placeholder={t("guildBadges.categories.namePlaceholder")}
                  onChange={(e) => update(i, { name: e.target.value })} className="h-8 flex-1" />
                <Button type="button" size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground" aria-label={t("guildBadges.categories.remove", { name: c.name })}
                  onClick={() => setDraft(list.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>
              </div>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("guildBadges.categories.natures")}>
                {ENTITY_KINDS.map((k) => {
                  const on = c.natures.includes(k);
                  const elsewhere = !on && owner.has(k) ? list[owner.get(k)!] : null;
                  return (
                    <button key={k} type="button" aria-pressed={on} disabled={!!elsewhere} onClick={() => toggle(i, k)}
                      title={elsewhere ? t("guildBadges.categories.elsewhere", { name: elsewhere.name || "…" }) : undefined}
                      className={cn("rounded-full border px-2.5 py-1 text-xs transition-colors",
                        on ? "border-transparent text-white" : "border-border hover:bg-muted/50",
                        elsewhere && "cursor-not-allowed opacity-40 hover:bg-transparent")}
                      style={on ? { backgroundColor: c.color } : undefined}>
                      {t(`joinGuild.kinds.${k}`)}
                    </button>
                  );
                })}
              </div>
              {tried && mine.length > 0 && (
                <p className="text-xs text-destructive" role="alert">{mine.map((p) => t(`guildBadges.categories.problems.${p.problem}`)).join(" ")}</p>
              )}
            </li>
          );
        })}
      </ul>
      <Button type="button" size="sm" variant="outline" onClick={addCategory}>
        <Plus className="mr-1 h-4 w-4" />{t("guildBadges.categories.add")}
      </Button>
      <p className="text-sm text-muted-foreground">
        {list.length === 0 ? t("guildBadges.categories.none")
          : unranked.length ? t("guildBadges.categories.unranked", { list: unranked.map((k) => t(`joinGuild.kinds.${k}`)).join(", ") })
          : t("guildBadges.categories.allRanked")}
      </p>
      {(dirty || busy) && (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" disabled={busy} onClick={save}>{busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}{t("guildBadges.categories.save")}</Button>
          <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => { setDraft(null); setTried(false); }}>{t("guildBadges.categories.reset")}</Button>
        </div>
      )}
    </section>
  );
}
