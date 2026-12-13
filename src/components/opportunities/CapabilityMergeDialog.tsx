import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Combine, FolderTree, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { suggestMergeGroups } from "@/lib/capabilityMerge";
import { groupReady, NEW_DOMAIN, type GroupMode } from "@/lib/capabilityDomains";

type Cap = { id: string; ids: string[]; label: string };
interface Group { keep: string; members: Set<string>; mode: GroupMode; name: string; target: string }

/**
 * Regrouper ses compétences : des groupes proposés, que la personne ajuste (décocher, composer un groupe à la main).
 * Chaque groupe se fusionne (un libellé gardé, merge_capabilities écarte les autres) ou se range dans un domaine
 * (les compétences restent comme nuances et le domaine se réserve, group_capabilities ; PA, 2026-12-13).
 */
export function CapabilityMergeDialog({ caps, domains = [], open, onOpenChange, onDone }: {
  caps: Cap[];
  /** Les domaines existants de la personne, où ranger un groupe. */
  domains?: { id: string; label: string }[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const { t, i18n } = useTranslation();
  const suggested = useMemo(() => suggestMergeGroups(caps), [caps]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [manual, setManual] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [lastOpen, setLastOpen] = useState(false);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) {
      // Doublons repérés : fusion par défaut ; un groupe composé à la main devient plutôt un domaine.
      setGroups(suggested.map((g) => ({ keep: g[0].id, members: new Set(g.map((c) => c.id)), mode: "merge" as GroupMode, name: "", target: NEW_DOMAIN })));
      setManual(new Set());
    }
  }
  const byId = new Map(caps.map((c) => [c.id, c]));
  const grouped = new Set(groups.flatMap((g) => [...g.members]));
  const rest = caps.filter((c) => !grouped.has(c.id));
  const ready = groups.filter((g) => groupReady({ mode: g.mode, size: g.members.size, name: g.name, target: g.target })
    && (g.mode === "domain" || g.members.has(g.keep)));
  const patch = (gi: number, p: Partial<Group>) => setGroups((gs) => gs.map((g, i) => (i === gi ? { ...g, ...p } : g)));

  const toggle = (gi: number, id: string) => setGroups((gs) => gs.map((g, i) => {
    if (i !== gi) return g;
    const members = new Set(g.members);
    if (members.has(id)) members.delete(id); else members.add(id);
    return { ...g, keep: members.has(g.keep) ? g.keep : [...members][0] ?? g.keep, members };
  }));
  const addManual = () => {
    if (manual.size < 2) return;
    setGroups((gs) => [...gs, { keep: [...manual][0], members: new Set(manual), mode: "domain", name: "", target: NEW_DOMAIN }]);
    setManual(new Set());
  };

  const merge = async () => {
    setBusy(true);
    let done = 0;
    try {
      for (const g of ready) {
        if (g.mode === "domain") {
          // Toutes les lignes d'une compétence (français et anglais) rejoignent le domaine.
          const ids = [...g.members].flatMap((id) => byId.get(id)?.ids ?? [id]);
          const { error } = await (supabase as any).rpc("group_capabilities", {
            p_ids: ids, p_label: g.target === NEW_DOMAIN ? g.name.trim() : null, p_lang: i18n.language,
            p_domain: g.target === NEW_DOMAIN ? null : g.target,
          });
          if (error) throw error;
          done++;
          continue;
        }
        const keep = byId.get(g.keep)!;
        // Une même compétence peut exister en français et en anglais (ids) : toutes ses lignes suivent.
        const others = [...g.members].filter((id) => id !== g.keep).flatMap((id) => byId.get(id)?.ids ?? [id]);
        const { error } = await (supabase as any).rpc("merge_capabilities", { p_keep: keep.ids[0], p_merge: [...others, ...keep.ids.slice(1)] });
        if (error) throw error;
        done++;
      }
      toast.success(t("capabilities.merge.applied", { count: done }));
      onOpenChange(false);
    } catch (e: any) {
      toast.error(t("capabilities.saveFailed"), { description: e?.message });
    } finally {
      setBusy(false);
      if (done) onDone();
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("capabilities.merge.title")}</DialogTitle>
          <DialogDescription>{t("capabilities.merge.intro")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {groups.length === 0 && <p className="text-sm text-muted-foreground">{t("capabilities.merge.none")}</p>}
          {groups.map((g, gi) => (
            <fieldset key={gi} className="rounded-xl border border-border p-3 space-y-1.5">
              <legend className="px-1 text-[11px] text-muted-foreground">{t(g.mode === "merge" ? "capabilities.merge.keepHint" : "capabilities.domains.hint")}</legend>
              <div role="radiogroup" aria-label={t("capabilities.domains.mode")} className="flex flex-wrap gap-1.5 pb-1">
                {(["domain", "merge"] as GroupMode[]).map((mode) => (
                  <button key={mode} type="button" role="radio" aria-checked={g.mode === mode} onClick={() => patch(gi, { mode })}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs ${g.mode === mode ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:border-primary/50"}`}>
                    {mode === "domain" ? <FolderTree className="h-3 w-3" /> : <Combine className="h-3 w-3" />}
                    {t(`capabilities.domains.modes.${mode}`)}
                  </button>
                ))}
              </div>
              {g.mode === "domain" && (
                <div className="flex flex-col gap-1.5 pb-1 sm:flex-row">
                  {domains.length > 0 && (
                    <select aria-label={t("capabilities.domains.target")} value={g.target} onChange={(e) => patch(gi, { target: e.target.value })}
                      className="h-8 rounded-md border border-input bg-background px-2 text-sm sm:w-56">
                      <option value={NEW_DOMAIN}>{t("capabilities.domains.newDomain")}</option>
                      {domains.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                    </select>
                  )}
                  {g.target === NEW_DOMAIN && (
                    <Input value={g.name} maxLength={80} onChange={(e) => patch(gi, { name: e.target.value })} className="h-8 text-sm flex-1"
                      aria-label={t("capabilities.domains.name")} placeholder={t("capabilities.domains.namePlaceholder")} />
                  )}
                </div>
              )}
              {[...new Set([...g.members, ...(suggested[gi]?.map((c) => c.id) ?? [])])].map((id) => {
                const c = byId.get(id);
                if (!c) return null;
                const inGroup = g.members.has(id);
                return (
                  <div key={id} className="flex items-center gap-2 text-sm">
                    <Checkbox checked={inGroup} onCheckedChange={() => toggle(gi, id)} aria-label={c.label} />
                    <label className={`flex flex-1 items-center gap-2 ${inGroup ? "" : "text-muted-foreground line-through"}`}>
                      {g.mode === "merge" && (
                        <input type="radio" name={`keep-${gi}`} checked={g.keep === id} disabled={!inGroup}
                          onChange={() => setGroups((gs) => gs.map((x, i) => (i === gi ? { ...x, keep: id } : x)))} />
                      )}
                      <span className={g.mode === "merge" && g.keep === id && inGroup ? "font-medium" : ""}>{c.label}</span>
                    </label>
                  </div>
                );
              })}
            </fieldset>
          ))}
          {rest.length > 1 && (
            <section className="rounded-xl border border-dashed border-border p-3 space-y-2">
              <p className="text-xs font-medium text-muted-foreground">{t("capabilities.merge.manual")}</p>
              <div className="flex flex-wrap gap-1.5">
                {rest.map((c) => (
                  <button key={c.id} type="button" aria-pressed={manual.has(c.id)}
                    onClick={() => setManual((m) => { const n = new Set(m); if (n.has(c.id)) n.delete(c.id); else n.add(c.id); return n; })}
                    className={`rounded-full border px-2.5 py-1 text-xs ${manual.has(c.id) ? "border-primary bg-primary/10 text-primary" : "border-border hover:border-primary/50"}`}>
                    {c.label}
                  </button>
                ))}
              </div>
              <Button size="sm" variant="outline" disabled={manual.size < 2} onClick={addManual}>{t("capabilities.merge.addGroup")}</Button>
            </section>
          )}
          <p className="text-xs text-muted-foreground">{t("capabilities.merge.services")}</p>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>{t("questJoin.cancel")}</Button>
          <Button onClick={merge} disabled={busy || !ready.length}>
            {busy ? <Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> : <Combine className="h-4 w-4 mr-1.5" />}
            {t("capabilities.merge.apply", { count: ready.length })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
