import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Circle, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";

/**
 * Après une création rapide (nom seul), les admins voient les étapes facultatives : type, territoire, cotisation.
 * Visible tant que la cotisation n'est pas décidée (guilds.dues_reminder_at, 20261220090000_guild_dues_reminder.sql) ;
 * « Pas de cotisation » arrête les relances. Une guilde sans cotisation reste ouverte et participative.
 */
export function GuildFirstSteps({ guild, hasTerritory }: { guild: { id: string; name: string; type?: string | null; dues_reminder_at?: string | null }; hasTerritory: boolean }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  if (!guild.dues_reminder_at) return null;

  const settings = (tab: string) => `/guilds/${guild.id}/settings?tab=${tab}`;
  const noDues = async () => {
    setBusy(true);
    const { error } = await supabase.from("guilds").update({ dues_reminder_at: null } as never).eq("id", guild.id);
    setBusy(false);
    if (error) { toast.error(t("guildFirstSteps.failed"), { description: error.message }); return; }
    toast.success(t("guildFirstSteps.noDuesSaved"));
    qc.invalidateQueries({ queryKey: ["guild", guild.id] });
  };
  const step = (done: boolean, label: string, action: React.ReactNode) => (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2">
      <span className="flex items-center gap-2 text-sm">
        {done ? <Check className="h-4 w-4 text-primary" aria-hidden /> : <Circle className="h-4 w-4 text-muted-foreground" aria-hidden />}
        <span className={done ? "text-muted-foreground line-through" : undefined}>{label}</span>
      </span>
      {!done && action}
    </li>
  );

  return (
    <section className="mt-4 rounded-xl border border-primary/30 bg-primary/5 p-4" aria-labelledby="first-steps-title">
      <h2 id="first-steps-title" className="font-display text-base font-semibold">{t("guildFirstSteps.title", { guild: guild.name })}</h2>
      <p className="text-sm text-muted-foreground">{t("guildFirstSteps.hint")}</p>
      <ul className="mt-2 divide-y divide-border">
        {step(!!guild.type && guild.type !== "GUILD", t("guildFirstSteps.type"),
          <Button size="sm" variant="outline" asChild><Link to={settings("identity")}>{t("guildFirstSteps.set")}</Link></Button>)}
        {step(hasTerritory, t("guildFirstSteps.territory"),
          <Button size="sm" variant="outline" asChild><Link to={settings("identity")}>{t("guildFirstSteps.set")}</Link></Button>)}
        {step(false, t("guildFirstSteps.dues"), (
          <span className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" disabled={busy} onClick={noDues}>{busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}{t("guildFirstSteps.noDues")}</Button>
            <Button size="sm" variant="outline" asChild><Link to={settings("membership")}>{t("guildFirstSteps.euros")}</Link></Button>
            <Button size="sm" variant="outline" asChild><Link to={settings("membership")}>{t("guildFirstSteps.coins")}</Link></Button>
          </span>
        ))}
      </ul>
      <p className="mt-2 text-xs text-muted-foreground">{t("guildFirstSteps.open")}</p>
    </section>
  );
}
