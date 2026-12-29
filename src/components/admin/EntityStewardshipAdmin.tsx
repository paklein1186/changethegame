import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, Building2, Loader2, Shield } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import {
  stewardableId, stewardshipChanges, stewardshipErrorKey, stewardshipState, type StewardableEntity,
} from "@/lib/guildStewardship";

const rpc = (fn: string, args?: Record<string, unknown>) =>
  (supabase as any).rpc(fn, args) as Promise<{ data: any; error: { message: string } | null }>;

/** Ce qui distingue les guildes des organisations : fonctions, clés de texte, adresse des fiches. */
export interface StewardshipKind {
  list: string;
  release: string;
  restore: string;
  arg: string;
  /** Préfixe des textes propres à ce type ; les autres viennent de stewardship.*. */
  texts: string;
  path: (id: string) => string;
  icon: "guild" | "company";
  invalidate: string[][];
}

export const GUILD_STEWARDSHIP: StewardshipKind = {
  list: "my_stewardable_guilds", release: "release_guild_to_pi", restore: "restore_guild_from_pi", arg: "p_guild_id",
  texts: "stewardship", path: (id) => `/guilds/${id}`, icon: "guild",
  invalidate: [["my-active-quests"], ["my-guilds-activity"]],
};

export const COMPANY_STEWARDSHIP: StewardshipKind = {
  list: "my_stewardable_companies", release: "release_company_to_pi", restore: "restore_company_from_pi", arg: "p_company_id",
  texts: "stewardship.company", path: (id) => `/companies/${id}`, icon: "company",
  invalidate: [["my-home-profile"], ["my-journeys"]],
};

/**
 * « Fiches que je tiens » : cocher les fiches à laisser reprendre. Une fiche cochée passe à Pi ; on la garde en
 * intendant (droits, veilles), mais elle sort du profil, de l'accueil et des parcours jusqu'à sa revendication.
 */
export function EntityStewardshipAdmin({ kind }: { kind: StewardshipKind }) {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const [wanted, setWanted] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  // Un texte propre au type s'il existe, sinon celui des guildes.
  const tx = (key: string, opts?: Record<string, unknown>) =>
    i18n.exists(`${kind.texts}.${key}`, opts) ? t(`${kind.texts}.${key}`, opts) : t(`stewardship.${key}`, opts);

  const { data: items = [], isPending, error } = useQuery({
    queryKey: [kind.list],
    queryFn: async (): Promise<StewardableEntity[]> => {
      const { data, error } = await rpc(kind.list);
      if (error) throw new Error(error.message);
      return (data ?? []) as StewardableEntity[];
    },
  });

  useEffect(() => {
    setWanted(new Set(items.filter((g) => g.stewarded).map(stewardableId)));
  }, [items]);

  const changes = useMemo(() => stewardshipChanges(items, wanted), [items, wanted]);
  const counts = useMemo(() => ({ total: items.length, stewarded: items.filter((g) => g.stewarded).length }), [items]);
  const nameOf = (id: string) => items.find((g) => stewardableId(g) === id)?.name ?? id;

  const toggle = (id: string, on: boolean) => setWanted((prev) => {
    const next = new Set(prev);
    if (on) next.add(id); else next.delete(id);
    return next;
  });
  const checkAll = () => setWanted(new Set(items.filter((g) => ["mine", "stewarded"].includes(stewardshipState(g))).map(stewardableId)));

  const save = async () => {
    setBusy(true);
    const failed: string[] = [];
    for (const [fn, ids] of [[kind.release, changes.release], [kind.restore, changes.restore]] as const) {
      for (const id of ids) {
        const { error } = await rpc(fn, { [kind.arg]: id });
        if (error) failed.push(`${nameOf(id)} : ${tx(`errors.${stewardshipErrorKey(error.message) ?? "not_allowed"}`)}`);
      }
    }
    setBusy(false);
    const done = changes.release.length + changes.restore.length - failed.length;
    if (done > 0) toast.success(tx("saved", { count: done }));
    if (failed.length) toast.error(tx("someFailed", { count: failed.length }), { description: failed.slice(0, 5).join("\n") });
    void qc.invalidateQueries({ queryKey: [kind.list] });
    for (const key of kind.invalidate) void qc.invalidateQueries({ queryKey: key });
  };

  if (isPending) return <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />{tx("loading")}</div>;
  if (error) return <p className="text-sm text-destructive">{tx("loadFailed")}</p>;

  const pending = changes.release.length + changes.restore.length;
  const Icon = kind.icon === "company" ? Building2 : Shield;
  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground space-y-1">
        <p className="flex items-center gap-2 font-medium text-foreground"><Bot className="h-4 w-4 text-primary" />{tx("title")}</p>
        <p>{tx("explain")}</p>
        <p>{tx("explainClaim")}</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm text-muted-foreground">{tx("counts", { total: counts.total, stewarded: counts.stewarded })}</span>
        <Button size="sm" variant="outline" onClick={checkAll}>{tx("checkAll")}</Button>
        <Button size="sm" className="ml-auto" disabled={busy || pending === 0} onClick={() => void save()}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          {tx("save", { release: changes.release.length, restore: changes.restore.length })}
        </Button>
      </div>
      <ul className="divide-y divide-border rounded-lg border border-border bg-card">
        {items.map((g) => {
          const id = stewardableId(g);
          const state = stewardshipState(g);
          const editable = state === "mine" || (state === "stewarded" && g.pending_claims === 0);
          return (
            <li key={id} className="flex flex-wrap items-center gap-3 px-3 py-2">
              <Checkbox checked={wanted.has(id)} disabled={!editable || busy}
                onCheckedChange={(v) => toggle(id, v === true)} aria-label={tx("toggle", { name: g.name })} />
              {g.logo_url ? <img src={g.logo_url} alt="" className="h-6 w-6 rounded object-cover" /> : <Icon className="h-5 w-5 text-muted-foreground" />}
              <Link to={kind.path(id)} className="min-w-0 flex-1 truncate font-medium hover:text-primary">{g.name}</Link>
              <span className="text-xs text-muted-foreground tabular-nums">
                {tx("figures", { members: g.members, quests: g.quests, needs: g.open_needs })}
              </span>
              {state !== "mine" && <Badge variant={state === "stewarded" ? "secondary" : "outline"} className="text-xs">{tx(`state.${state}`)}</Badge>}
              {g.pending_claims > 0 && <Badge className="text-xs">{tx("pendingClaims", { count: g.pending_claims })}</Badge>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
