import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

export const ENTRY_MODES = ["default", "ouvert", "sous_validation", "ferme"] as const;
export type EntryModeChoice = (typeof ENTRY_MODES)[number];

/** Ce que set_quest_entry_mode enregistre : vide pour « comme la visibilité de la quête ». */
export const entryModeParam = (choice: EntryModeChoice): string | null => (choice === "default" ? null : choice);

/**
 * Mode d'entrée d'une quête (quests.entry_mode), réglable par ses responsables (set_quest_entry_mode) : jusqu'ici
 * seul le site de Trois-Tiers le réglait. Vide : une quête publique s'ouvre à qui valide son cadre, les autres se
 * rejoignent sur demande (quest_entry_mode).
 */
export function QuestEntryModeSection({ questId }: { questId: string }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [choice, setChoice] = useState<EntryModeChoice | null>(null);
  const [saving, setSaving] = useState(false);

  const { data } = useQuery({
    queryKey: ["quest-entry-mode", questId],
    queryFn: async () => {
      const [{ data: q }, { data: effective }] = await Promise.all([
        supabase.from("quests").select("entry_mode").eq("id", questId).maybeSingle(),
        (supabase as any).rpc("quest_entry_mode", { _quest_id: questId }),
      ]);
      return { stored: ((q as { entry_mode?: string | null } | null)?.entry_mode ?? null) as string | null, effective: effective as string | null };
    },
  });

  useEffect(() => {
    if (data && choice === null) setChoice((data.stored ?? "default") as EntryModeChoice);
  }, [data, choice]);

  const save = async () => {
    if (!choice) return;
    setSaving(true);
    const { error } = await (supabase as any).rpc("set_quest_entry_mode", { p_quest_id: questId, p_mode: entryModeParam(choice) });
    setSaving(false);
    if (error) { toast.error(t("questEntryMode.failed"), { description: error.message }); return; }
    toast.success(t("questEntryMode.saved"));
    qc.invalidateQueries({ queryKey: ["quest-entry-mode", questId] });
    qc.invalidateQueries({ queryKey: ["quest", questId] });
  };

  if (!data || !choice) return null;
  return (
    <section className="space-y-3" aria-labelledby="quest-entry-mode-title">
      <div>
        <h2 id="quest-entry-mode-title" className="text-base font-semibold">{t("questEntryMode.title")}</h2>
        <p className="text-sm text-muted-foreground">{t("questEntryMode.hint")}</p>
      </div>
      <div className="space-y-2" role="radiogroup">
        {ENTRY_MODES.map((m) => (
          <label key={m} className="flex items-start gap-2 rounded-lg border border-border p-3 cursor-pointer has-[:checked]:border-primary">
            <input type="radio" name="quest-entry-mode" className="mt-1" checked={choice === m} onChange={() => setChoice(m)} />
            <span>
              <span className="block text-sm font-medium">
                {m === "default" ? t("questEntryMode.modes.default", { mode: t(`questEntryMode.modes.${data.effective ?? "ouvert"}`) }) : t(`questEntryMode.modes.${m}`)}
              </span>
              <span className="block text-xs text-muted-foreground">{t(`questEntryMode.hints.${m}`)}</span>
            </span>
          </label>
        ))}
      </div>
      <Button size="sm" onClick={save} disabled={saving || choice === (data.stored ?? "default")}>
        {saving && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />}{t("questEntryMode.save")}
      </Button>
    </section>
  );
}
