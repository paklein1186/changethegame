import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, Loader2, Shield } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import {
  stewardshipChanges, stewardshipErrorKey, stewardshipState, type StewardableGuild,
} from "@/lib/guildStewardship";

const rpc = (fn: string, args?: Record<string, unknown>) =>
  (supabase as any).rpc(fn, args) as Promise<{ data: any; error: { message: string } | null }>;

/**
 * Admin › Guildes › « Fiches que je tiens » : cocher les guildes à laisser reprendre. Une guilde cochée passe à Pi ;
 * on la garde en intendant (droits, veilles), mais elle sort de l'accueil et des parcours jusqu'à sa revendication.
 */
export function GuildStewardshipAdmin() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [wanted, setWanted] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  const { data: guilds = [], isPending, error } = useQuery({
    queryKey: ["my-stewardable-guilds"],
    queryFn: async (): Promise<StewardableGuild[]> => {
      const { data, error } = await rpc("my_stewardable_guilds");
      if (error) throw new Error(error.message);
      return (data ?? []) as StewardableGuild[];
    },
  });

  useEffect(() => {
    setWanted(new Set(guilds.filter((g) => g.stewarded).map((g) => g.guild_id)));
  }, [guilds]);

  const changes = useMemo(() => stewardshipChanges(guilds, wanted), [guilds, wanted]);
  const counts = useMemo(() => ({
    total: guilds.length,
    stewarded: guilds.filter((g) => g.stewarded).length,
  }), [guilds]);

  const toggle = (id: string, on: boolean) => setWanted((prev) => {
    const next = new Set(prev);
    if (on) next.add(id); else next.delete(id);
    return next;
  });
  const checkAll = () => setWanted(new Set(guilds.filter((g) => ["mine", "stewarded"].includes(stewardshipState(g))).map((g) => g.guild_id)));

  const save = async () => {
    setBusy(true);
    const failed: string[] = [];
    for (const id of changes.release) {
      const { error } = await rpc("release_guild_to_pi", { p_guild_id: id });
      if (error) failed.push(`${guilds.find((g) => g.guild_id === id)?.name ?? id} : ${t(`stewardship.errors.${stewardshipErrorKey(error.message) ?? "not_allowed"}`)}`);
    }
    for (const id of changes.restore) {
      const { error } = await rpc("restore_guild_from_pi", { p_guild_id: id });
      if (error) failed.push(`${guilds.find((g) => g.guild_id === id)?.name ?? id} : ${t(`stewardship.errors.${stewardshipErrorKey(error.message) ?? "not_allowed"}`)}`);
    }
    setBusy(false);
    const done = changes.release.length + changes.restore.length - failed.length;
    if (done > 0) toast.success(t("stewardship.saved", { count: done }));
    if (failed.length) toast.error(t("stewardship.someFailed", { count: failed.length }), { description: failed.slice(0, 5).join("\n") });
    void qc.invalidateQueries({ queryKey: ["my-stewardable-guilds"] });
    void qc.invalidateQueries({ queryKey: ["my-active-quests"] });
    void qc.invalidateQueries({ queryKey: ["my-guilds-activity"] });
  };

  if (isPending) return <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />{t("stewardship.loading")}</div>;
  if (error) return <p className="text-sm text-destructive">{t("stewardship.loadFailed")}</p>;

  const pending = changes.release.length + changes.restore.length;
  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground space-y-1">
        <p className="flex items-center gap-2 font-medium text-foreground"><Bot className="h-4 w-4 text-primary" />{t("stewardship.title")}</p>
        <p>{t("stewardship.explain")}</p>
        <p>{t("stewardship.explainClaim")}</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm text-muted-foreground">{t("stewardship.counts", { total: counts.total, stewarded: counts.stewarded })}</span>
        <Button size="sm" variant="outline" onClick={checkAll}>{t("stewardship.checkAll")}</Button>
        <Button size="sm" className="ml-auto" disabled={busy || pending === 0} onClick={() => void save()}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          {t("stewardship.save", { release: changes.release.length, restore: changes.restore.length })}
        </Button>
      </div>
      <ul className="divide-y divide-border rounded-lg border border-border bg-card">
        {guilds.map((g) => {
          const state = stewardshipState(g);
          const editable = state === "mine" || (state === "stewarded" && g.pending_claims === 0);
          return (
            <li key={g.guild_id} className="flex flex-wrap items-center gap-3 px-3 py-2">
              <Checkbox checked={wanted.has(g.guild_id)} disabled={!editable || busy}
                onCheckedChange={(v) => toggle(g.guild_id, v === true)} aria-label={t("stewardship.toggle", { name: g.name })} />
              {g.logo_url ? <img src={g.logo_url} alt="" className="h-6 w-6 rounded object-cover" /> : <Shield className="h-5 w-5 text-muted-foreground" />}
              <Link to={`/guilds/${g.guild_id}`} className="min-w-0 flex-1 truncate font-medium hover:text-primary">{g.name}</Link>
              <span className="text-xs text-muted-foreground tabular-nums">
                {t("stewardship.figures", { members: g.members, quests: g.quests, needs: g.open_needs })}
              </span>
              {state !== "mine" && <Badge variant={state === "stewarded" ? "secondary" : "outline"} className="text-xs">{t(`stewardship.state.${state}`)}</Badge>}
              {g.pending_claims > 0 && <Badge className="text-xs">{t("stewardship.pendingClaims", { count: g.pending_claims })}</Badge>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
