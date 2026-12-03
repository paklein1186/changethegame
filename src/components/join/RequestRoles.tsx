import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { type MyRoleRequest, type RequestableRole, roleRequestError, roleRequestState } from "@/lib/roleRequests";

const db = supabase as any; // colonnes et table de 20261217090000, absentes des types générés

/**
 * Badges qui donnent des droits (accompagnant, actif…) et que la guilde laisse demander : un admin valide.
 * Les badges des formules n'y sont pas : le paiement les donne.
 */
export function RequestRoles({ guildId, userId, guildName }: { guildId: string; userId: string; guildName: string }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const key = ["requestable-roles", guildId, userId];
  const [asking, setAsking] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const { data } = useQuery({
    queryKey: key,
    queryFn: async () => {
      const [{ data: roles }, { data: plans }, { data: held }, { data: requests }] = await Promise.all([
        db.from("entity_roles").select("id, name, color, code, how_obtained, opens, validated_by, requires_dues")
          .eq("entity_type", "guild").eq("entity_id", guildId).eq("requestable", true).eq("is_default", false).order("sort_order"),
        db.from("guild_membership_plans").select("badge_codes").eq("guild_id", guildId),
        db.from("entity_member_roles").select("entity_role_id, expires_at").eq("user_id", userId),
        db.from("guild_role_requests").select("id, entity_role_id, status, created_at").eq("guild_id", guildId).eq("user_id", userId),
      ]);
      const planCodes = new Set(((plans ?? []) as { badge_codes: string[] | null }[]).flatMap((p) => p.badge_codes ?? []));
      const now = Date.now();
      return {
        roles: ((roles ?? []) as (RequestableRole & { code: string | null })[]).filter((r) => !r.code || !planCodes.has(r.code)),
        held: new Set(((held ?? []) as { entity_role_id: string; expires_at: string | null }[])
          .filter((h) => !h.expires_at || Date.parse(h.expires_at) > now).map((h) => h.entity_role_id)),
        requests: (requests ?? []) as MyRoleRequest[],
      };
    },
  });
  if (!data?.roles.length) return null;

  const fail = (msg: string) => toast({ title: t(`roleRequests.errors.${roleRequestError(msg)}`), variant: "destructive" });
  const send = async (roleId: string) => {
    setBusy(roleId);
    const { error } = await db.rpc("request_guild_role", { p_role_id: roleId, p_message: message.trim() || null });
    setBusy(null);
    if (error) { fail(error.message); return; }
    toast({ title: t("roleRequests.sent") });
    setAsking(null);
    setMessage("");
    qc.invalidateQueries({ queryKey: key });
  };
  const cancel = async (requestId: string, roleId: string) => {
    setBusy(roleId);
    const { error } = await db.rpc("cancel_guild_role_request", { p_request_id: requestId });
    setBusy(null);
    if (error) { fail(error.message); return; }
    qc.invalidateQueries({ queryKey: key });
  };

  return (
    <section className="space-y-3">
      <header className="space-y-1">
        <h2 className="font-display text-lg font-semibold">{t("roleRequests.title")}</h2>
        <p className="text-sm text-muted-foreground">{t("roleRequests.hint", { guild: guildName })}</p>
      </header>
      <ul className="divide-y divide-border rounded-xl border border-border bg-card">
        {data.roles.map((r) => {
          const state = roleRequestState(r.id, data.held, data.requests);
          const pending = data.requests.find((q) => q.entity_role_id === r.id && q.status === "pending");
          return (
            <li key={r.id} className="space-y-2 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="flex items-center gap-2 text-sm font-semibold">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: r.color ?? "#64748b" }} aria-hidden />
                    {r.name}
                  </p>
                  {r.opens && <p className="text-sm text-muted-foreground">{r.opens}</p>}
                  {(r.how_obtained || r.validated_by) && (
                    <p className="text-xs text-muted-foreground">{[r.how_obtained, r.validated_by && t("roleRequests.validatedBy", { who: r.validated_by })].filter(Boolean).join(" · ")}</p>
                  )}
                  {r.requires_dues && <p className="text-xs text-muted-foreground">{t("roleRequests.needsDues")}</p>}
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  {state === "held" && <Badge>{t("roleRequests.held")}</Badge>}
                  {state === "pending" && (
                    <>
                      <Badge variant="outline">{t("roleRequests.pending")}</Badge>
                      <Button size="sm" variant="ghost" disabled={busy === r.id} onClick={() => cancel(pending!.id, r.id)}>{t("roleRequests.cancel")}</Button>
                    </>
                  )}
                  {(state === "open" || state === "refused") && asking !== r.id && (
                    <>
                      {state === "refused" && <Badge variant="outline">{t("roleRequests.refusedState")}</Badge>}
                      <Button size="sm" variant="outline" onClick={() => { setAsking(r.id); setMessage(""); }}>
                        {t(state === "refused" ? "roleRequests.askAgain" : "roleRequests.ask")}
                      </Button>
                    </>
                  )}
                </div>
              </div>
              {asking === r.id && (
                <div className="space-y-2">
                  <Textarea rows={2} maxLength={500} value={message} placeholder={t("roleRequests.messagePlaceholder")} aria-label={t("roleRequests.message")}
                    onChange={(e) => setMessage(e.target.value)} />
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" disabled={busy === r.id} onClick={() => send(r.id)}>
                      {busy === r.id && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}{t("roleRequests.send")}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setAsking(null)}>{t("joinGuild.back")}</Button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
