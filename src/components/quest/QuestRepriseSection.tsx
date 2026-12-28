import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Switch } from "@/components/ui/switch";

/** Les responsables refusent (ou rouvrent) la reprise de leur quête : ouverte par défaut (décision de PA, 2026-12-28). */
export function QuestRepriseSection({ questId }: { questId: string }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [saving, setSaving] = useState(false);
  const { data: open } = useQuery({
    queryKey: ["quest-reprise-open", questId],
    retry: false,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("quests").select("reprise_open").eq("id", questId).maybeSingle();
      if (error) throw error;
      return (data?.reprise_open ?? null) as boolean | null;
    },
  });
  if (typeof open !== "boolean") return null;

  const change = async (next: boolean) => {
    setSaving(true);
    const { error } = await (supabase as any).rpc("set_quest_reprise_open", { p_quest_id: questId, p_open: next });
    setSaving(false);
    if (error) { toast.error(t("questReprise.settings.failed"), { description: error.message }); return; }
    qc.setQueryData(["quest-reprise-open", questId], next);
    qc.invalidateQueries({ queryKey: ["quest-lineage", questId] });
    toast.success(t(next ? "questReprise.settings.opened" : "questReprise.settings.closed"));
  };

  return (
    <section className="flex items-start justify-between gap-4">
      <div>
        <label htmlFor="quest-reprise-open" className="text-base font-semibold">{t("questReprise.settings.title")}</label>
        <p className="text-sm text-muted-foreground">{t("questReprise.settings.hint")}</p>
      </div>
      <Switch id="quest-reprise-open" checked={open} disabled={saving} onCheckedChange={change} />
    </section>
  );
}
