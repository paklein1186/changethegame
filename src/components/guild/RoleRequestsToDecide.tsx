import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { roleRequestError } from "@/lib/roleRequests";

const db = supabase as any; // table de 20261217090000, absente des types générés

interface Pending {
  id: string; user_id: string; message: string | null; created_at: string;
  entity_roles: { name: string; color: string | null; duration: string } | null;
}

export const roleRequestsKey = (guildId: string) => ["guild-role-requests", guildId];

/** Réglages → Badges : les badges demandés par des membres, à accepter ou refuser. Rien quand il n'y en a pas. */
export function RoleRequestsToDecide({ guildId, onDecided }: { guildId: string; onDecided: () => void }) {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const [ends, setEnds] = useState<Record<string, string>>({});
  const { data = [] } = useQuery({
    queryKey: roleRequestsKey(guildId),
    queryFn: async () => {
      const { data: rows, error } = await db.from("guild_role_requests")
        .select("id, user_id, message, created_at, entity_roles(name, color, duration)")
        .eq("guild_id", guildId).eq("status", "pending").order("created_at");
      if (error) throw error;
      const list = (rows ?? []) as Pending[];
      const ids = [...new Set(list.map((r) => r.user_id))];
      const people: { user_id: string; name: string | null }[] = ids.length
        ? (await supabase.from("profiles").select("user_id, name").in("user_id", ids)).data ?? [] : [];
      const names = new Map(people.map((p) => [p.user_id, p.name]));
      return list.map((r) => ({ ...r, name: names.get(r.user_id) || t("roleRequests.someone") }));
    },
  });
  if (!data.length) return null;

  const decide = async (r: (typeof data)[number], approve: boolean) => {
    const end = ends[r.id];
    setBusy(r.id);
    const { error } = await db.rpc("decide_guild_role_request", {
      p_request_id: r.id, p_approve: approve, p_expires_at: approve && end ? new Date(`${end}T23:59:59`).toISOString() : null,
    });
    setBusy(null);
    if (error) { toast.error(t(`roleRequests.errors.${roleRequestError(error.message)}`)); return; }
    toast.success(t(approve ? "roleRequests.granted" : "roleRequests.refused", { name: r.name, badge: r.entity_roles?.name ?? "" }));
    qc.invalidateQueries({ queryKey: roleRequestsKey(guildId) });
    onDecided();
  };

  return (
    <section className="space-y-3 rounded-lg border border-primary/40 bg-primary/5 p-4" aria-labelledby="role-requests-title">
      <h2 id="role-requests-title" className="text-base font-semibold">{t("roleRequests.adminTitle", { count: data.length })}</h2>
      <ul className="divide-y divide-border">
        {data.map((r) => {
          const needsEnd = r.entity_roles?.duration === "on_assign";
          return (
            <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
              <div className="min-w-[14rem] flex-1 space-y-1 text-sm">
                <p className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{r.name}</span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-border px-2 py-0.5 text-xs">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: r.entity_roles?.color ?? "#64748b" }} aria-hidden />
                    {r.entity_roles?.name}
                  </span>
                  <span className="text-xs text-muted-foreground">{new Date(r.created_at).toLocaleDateString(i18n.language)}</span>
                </p>
                {r.message && <p className="whitespace-pre-line text-muted-foreground">« {r.message} »</p>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {needsEnd && (
                  <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    {t("roleRequests.until")}
                    <Input type="date" className="h-8 w-40" value={ends[r.id] ?? ""} min={new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)}
                      onChange={(e) => setEnds((m) => ({ ...m, [r.id]: e.target.value }))} />
                  </label>
                )}
                <Button size="sm" disabled={busy === r.id || (needsEnd && !ends[r.id])} onClick={() => decide(r, true)}>
                  {busy === r.id ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Check className="mr-1 h-3.5 w-3.5" />}{t("roleRequests.accept")}
                </Button>
                <Button size="sm" variant="ghost" disabled={busy === r.id} onClick={() => decide(r, false)}><X className="mr-1 h-3.5 w-3.5" />{t("roleRequests.refuse")}</Button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
