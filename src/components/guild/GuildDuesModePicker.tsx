import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { duesModeUpdate, guildDuesMode, type GuildDuesMode } from "@/lib/guildSettingsSections";

const MODES: GuildDuesMode[] = ["none", "euros", "coins"];

/** Une seule cotisation à la fois : aucune, en euros ou en Coins. La page n'affiche ensuite que les réglages utiles. */
export function GuildDuesModePicker({ guild }: { guild: { id: string; euro_membership_enabled?: boolean | null; enable_membership?: boolean | null; dues_reminder_at?: string | null } }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const current = guildDuesMode(guild);
  const [mode, setMode] = useState<GuildDuesMode>(current);
  const [saving, setSaving] = useState(false);
  useEffect(() => setMode(current), [current]);

  // Tout choix enregistré arrête les relances de cotisation (20261220090000_guild_dues_reminder.sql).
  const save = async () => {
    setSaving(true);
    const { error } = await supabase.from("guilds").update({ ...duesModeUpdate(mode), dues_reminder_at: null } as never).eq("id", guild.id);
    setSaving(false);
    if (error) { toast.error(t("guildDuesMode.saveFailed"), { description: error.message }); return; }
    toast.success(t("guildDuesMode.saved"));
    qc.invalidateQueries({ queryKey: ["guild-settings", guild.id] });
    qc.invalidateQueries({ queryKey: ["guild", guild.id] });
  };

  return (
    <section className="space-y-3 max-w-2xl" aria-labelledby="dues-mode-title">
      <div>
        <h2 id="dues-mode-title" className="text-base font-semibold">{t("guildDuesMode.title")}</h2>
        <p className="text-sm text-muted-foreground">{t("guildDuesMode.hint")}</p>
      </div>
      <div role="radiogroup" aria-labelledby="dues-mode-title" className="grid gap-2 sm:grid-cols-3">
        {MODES.map((m) => (
          <label key={m} className={`flex cursor-pointer gap-2 rounded-lg border p-3 text-sm transition-colors ${mode === m ? "border-primary bg-primary/5" : "border-border hover:bg-muted/50"}`}>
            <input type="radio" name="dues-mode" value={m} checked={mode === m} onChange={() => setMode(m)} className="mt-0.5" />
            <span>
              <span className="block font-medium">{t(`guildDuesMode.modes.${m}`)}</span>
              <span className="block text-xs text-muted-foreground">{t(`guildDuesMode.hints.${m}`)}</span>
            </span>
          </label>
        ))}
      </div>
      {mode === current && current === "none" && guild.dues_reminder_at && (
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" variant="outline" onClick={save} disabled={saving}>
            {saving && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}{t("guildDuesMode.confirmNone")}
          </Button>
          <p className="text-xs text-muted-foreground">{t("guildDuesMode.confirmNoneHint")}</p>
        </div>
      )}
      {mode !== current && (
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" onClick={save} disabled={saving}>
            {saving && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}{t("guildDuesMode.save")}
          </Button>
          <p className="text-xs text-muted-foreground">{t("guildDuesMode.consequence")}</p>
        </div>
      )}
    </section>
  );
}
