import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, ArchiveRestore, Loader2, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AccessModePicker, type AccessValue } from "@/components/quest/AccessModePicker";
import { useGuildN3, type AccessMode, type MinLevel } from "@/components/quest/questAccess";

export interface QuestClass {
  id: string;
  code: string;
  label: string;
  description: string | null;
  access_mode: Exclude<AccessMode, "inherit"> | null;
  access_min_level: MinLevel;
  long_running: boolean;
  sort_order: number;
  archived_at: string | null;
}

/** Classes de quêtes d'une guilde (archivées comprises si demandé), dans l'ordre choisi par la guilde. */
export function useGuildQuestClasses(guildId: string | null | undefined, withArchived = false) {
  return useQuery({
    queryKey: ["guild-quest-classes", guildId, withArchived],
    enabled: !!guildId,
    queryFn: async (): Promise<QuestClass[]> => {
      let q = (supabase as any).from("guild_quest_classes")
        .select("id, code, label, description, access_mode, access_min_level, long_running, sort_order, archived_at")
        .eq("guild_id", guildId).order("sort_order").order("label");
      if (!withArchived) q = q.is("archived_at", null);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as QuestClass[];
    },
  });
}

/** Code d'une classe tiré de son nom : minuscules, sans accents, tirets bas (contrainte de la base). */
export const classCode = (label: string): string =>
  label.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40);

interface Form { id?: string; label: string; code: string; description: string; access: AccessValue; long_running: boolean }
const EMPTY: Form = { label: "", code: "", description: "", access: { mode: "inherit", minLevel: "N2" }, long_running: false };

/**
 * Réglages → Classes de quêtes : chaque classe donne l'accès par défaut de ses quêtes (une quête peut s'en écarter).
 * Une classe utilisée ne s'efface pas, elle se retire : ses quêtes la gardent, on ne la propose plus.
 */
export function GuildQuestClassesSettings({ guildId }: { guildId: string }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data: classes = [], isLoading } = useGuildQuestClasses(guildId, true);
  const n3 = useGuildN3(guildId);
  const [form, setForm] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const refresh = () => qc.invalidateQueries({ queryKey: ["guild-quest-classes", guildId] });

  const open = (c?: QuestClass) => setForm(c
    ? { id: c.id, label: c.label, code: c.code, description: c.description ?? "", long_running: c.long_running,
        access: { mode: c.access_mode ?? "inherit", minLevel: c.access_min_level ?? "N2" } }
    : { ...EMPTY });

  const save = async () => {
    if (!form) return;
    const code = form.id ? form.code : (form.code || classCode(form.label));
    if (!form.label.trim() || code.length < 2) { toast.error(t("questClasses.nameRequired")); return; }
    setSaving(true);
    const row = {
      label: form.label.trim(), description: form.description.trim() || null, long_running: form.long_running,
      access_mode: form.access.mode === "inherit" ? null : form.access.mode, access_min_level: form.access.minLevel,
    };
    const { error } = form.id
      ? await (supabase as any).from("guild_quest_classes").update(row).eq("id", form.id)
      : await (supabase as any).from("guild_quest_classes").insert({ ...row, guild_id: guildId, code, sort_order: (classes.length + 1) * 10 });
    setSaving(false);
    if (error) {
      toast.error(t("questClasses.saveFailed"), { description: error.code === "23505" ? t("questClasses.codeTaken") : error.message });
      return;
    }
    toast.success(t("questClasses.saved"));
    setForm(null);
    refresh();
  };

  const archive = async (c: QuestClass) => {
    setBusy(c.id);
    const { error } = await (supabase as any).from("guild_quest_classes")
      .update({ archived_at: c.archived_at ? null : new Date().toISOString() }).eq("id", c.id);
    setBusy(null);
    if (error) { toast.error(t("questClasses.saveFailed"), { description: error.message }); return; }
    refresh();
  };

  const accessLabel = (c: QuestClass) => c.access_mode
    ? `${t(`questAccess.mode.${c.access_mode}`)}${c.access_mode === "members" ? ` ${c.access_min_level}` : ""}`
    : t("questAccess.mode.inherit");

  return (
    <section className="space-y-4 max-w-2xl">
      <div>
        <h2 className="text-base font-semibold">{t("questClasses.title")}</h2>
        <p className="text-sm text-muted-foreground">{t("questClasses.hint")}</p>
      </div>

      {isLoading ? <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /> : !classes.length ? (
        <p className="text-sm text-muted-foreground rounded-lg border border-dashed border-border p-4">{t("questClasses.empty")}</p>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {classes.map((c) => (
            <li key={c.id} className={`flex items-start gap-3 p-3 ${c.archived_at ? "opacity-60" : ""}`}>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-medium">{c.label}</span>
                  <Badge variant="outline" className="text-[11px]">{accessLabel(c)}</Badge>
                  {c.long_running && <Badge variant="secondary" className="text-[11px]">{t("questClasses.longRunning")}</Badge>}
                  {c.archived_at && <Badge variant="secondary" className="text-[11px]">{t("questClasses.archived")}</Badge>}
                </div>
                {c.description && <p className="text-xs text-muted-foreground">{c.description}</p>}
                <p className="text-[11px] text-muted-foreground font-mono">{c.code}</p>
              </div>
              <div className="flex gap-1 shrink-0">
                <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={t("questClasses.edit")} onClick={() => open(c)}>
                  <Pencil className="h-3.5 w-3.5" />
                </Button>
                <Button size="icon" variant="ghost" className="h-8 w-8" disabled={busy === c.id}
                  aria-label={c.archived_at ? t("questClasses.restore") : t("questClasses.archive")}
                  title={c.archived_at ? t("questClasses.restore") : t("questClasses.archiveHint")} onClick={() => archive(c)}>
                  {busy === c.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : c.archived_at ? <ArchiveRestore className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Button size="sm" variant="outline" onClick={() => open()}><Plus className="h-3.5 w-3.5 mr-1" />{t("questClasses.add")}</Button>

      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{form?.id ? t("questClasses.edit") : t("questClasses.add")}</DialogTitle></DialogHeader>
          {form && (
            <div className="space-y-4">
              <label className="block space-y-1">
                <span className="text-sm font-medium">{t("questClasses.name")}</span>
                <Input value={form.label} maxLength={80} onChange={(e) => setForm({ ...form, label: e.target.value })} />
                {!form.id && form.label && <span className="block text-[11px] text-muted-foreground font-mono">{form.code || classCode(form.label)}</span>}
              </label>
              <label className="block space-y-1">
                <span className="text-sm font-medium">{t("questClasses.description")}</span>
                <Textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              </label>
              <div className="space-y-2">
                <p className="text-sm font-medium">{t("questClasses.access")}</p>
                <p className="text-xs text-muted-foreground">{t("questClasses.accessHint")}</p>
                <AccessModePicker value={form.access} onChange={(access) => setForm({ ...form, access })} guildId={guildId}
                  allowInherit inheritedLabel={t("questClasses.guildDefault")} n3Summary={n3.summary} disabled={saving} />
              </div>
              <label className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
                <span>
                  <span className="block text-sm font-medium">{t("questClasses.longRunning")}</span>
                  <span className="block text-xs text-muted-foreground">{t("questClasses.longRunningHint")}</span>
                </span>
                <Switch checked={form.long_running} onCheckedChange={(v) => setForm({ ...form, long_running: v })} />
              </label>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setForm(null)}>{t("questClasses.cancel")}</Button>
            <Button onClick={save} disabled={saving || !form?.label.trim()}>
              {saving && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}{t("questClasses.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
