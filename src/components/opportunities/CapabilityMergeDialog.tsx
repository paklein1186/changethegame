import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Combine, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { suggestMergeGroups } from "@/lib/capabilityMerge";

type Cap = { id: string; ids: string[]; label: string };
interface Group { keep: string; members: Set<string> }

/**
 * Regrouper ses compétences : des groupes proposés, que la personne ajuste (décocher, composer un groupe à la main).
 * Chaque groupe se fusionne : un libellé gardé, merge_capabilities écarte les autres. Les nuances proches restent
 * des compétences distinctes rangées dans le même secteur (les domaines ont été retirés, PA, 2026-12-13).
 */
export function CapabilityMergeDialog({ caps, entity = false, open, onOpenChange, onDone }: {
  caps: Cap[];
  /** Guilde ou organisation : elle parle d'elle-même (capabilities.entity.merge.*), sans profil ni services personnels. */
  entity?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const suggested = useMemo(() => suggestMergeGroups(caps), [caps]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [manual, setManual] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [lastOpen, setLastOpen] = useState(false);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) {
      setGroups(suggested.map((g) => ({ keep: g[0].id, members: new Set(g.map((c) => c.id)) })));
      setManual(new Set());
    }
  }
  const byId = new Map(caps.map((c) => [c.id, c]));
  const grouped = new Set(groups.flatMap((g) => [...g.members]));
  const rest = caps.filter((c) => !grouped.has(c.id));
  const ready = groups.filter((g) => g.members.size > 1 && g.members.has(g.keep));

  const toggle = (gi: number, id: string) => setGroups((gs) => gs.map((g, i) => {
    if (i !== gi) return g;
    const members = new Set(g.members);
    if (members.has(id)) members.delete(id); else members.add(id);
    return { ...g, keep: members.has(g.keep) ? g.keep : [...members][0] ?? g.keep, members };
  }));
  const addManual = () => {
    if (manual.size < 2) return;
    setGroups((gs) => [...gs, { keep: [...manual][0], members: new Set(manual) }]);
    setManual(new Set());
  };

  const merge = async () => {
    setBusy(true);
    let done = 0;
    try {
      for (const g of ready) {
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
          <DialogTitle>{t(entity ? "capabilities.entity.merge.title" : "capabilities.merge.title")}</DialogTitle>
          <DialogDescription>{t("capabilities.merge.intro")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {groups.length === 0 && <p className="text-sm text-muted-foreground">{t("capabilities.merge.none")}</p>}
          {groups.map((g, gi) => (
            <fieldset key={gi} className="rounded-xl border border-border p-3 space-y-1.5">
              <legend className="px-1 text-[11px] text-muted-foreground">{t("capabilities.merge.keepHint")}</legend>
              {[...new Set([...g.members, ...(suggested[gi]?.map((c) => c.id) ?? [])])].map((id) => {
                const c = byId.get(id);
                if (!c) return null;
                const inGroup = g.members.has(id);
                return (
                  <div key={id} className="flex items-center gap-2 text-sm">
                    <Checkbox checked={inGroup} onCheckedChange={() => toggle(gi, id)} aria-label={c.label} />
                    <label className={`flex flex-1 items-center gap-2 ${inGroup ? "" : "text-muted-foreground line-through"}`}>
                      <input type="radio" name={`keep-${gi}`} checked={g.keep === id} disabled={!inGroup}
                        onChange={() => setGroups((gs) => gs.map((x, i) => (i === gi ? { ...x, keep: id } : x)))} />
                      <span className={g.keep === id && inGroup ? "font-medium" : ""}>{c.label}</span>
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
          <p className="text-xs text-muted-foreground">{t(entity ? "capabilities.entity.merge.services" : "capabilities.merge.services")}</p>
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
