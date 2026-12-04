import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { WriteToGuild } from "@/components/guild/WriteToGuild";
import { badgesByFamily } from "@/lib/guildBadges";
import { type GuildBadgeForMe, type MyRoleRequest, badgeForMe, roleRequestError } from "@/lib/roleRequests";

const db = supabase as any; // colonnes et table de 20261217090000, absentes des types générés

/**
 * Sur /rejoindre : ce que la guilde décerne (statut, cartes d'accès, fonctions), rangé comme dans ses réglages.
 * Pour chaque badge, la personne voit si elle l'a (et jusqu'à quand), s'il vient avec une formule, s'il se demande
 * (un admin valide) ou si la guilde l'attribue seule. Distinct des lieux et organisations, qui ne donnent aucun niveau.
 */
export function GuildBadgesForMe({ guildId, userId, guildName, canAsk }: { guildId: string; userId: string; guildName: string; canAsk: boolean }) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const key = ["guild-badges-for-me", guildId, userId];
  const [asking, setAsking] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const { data } = useQuery({
    queryKey: key,
    queryFn: async () => {
      const [{ data: roles }, { data: plans }, { data: held }, { data: requests }] = await Promise.all([
        db.from("entity_roles").select("id, name, color, code, family, how_obtained, opens, validated_by, requires_dues, requestable, is_default, sort_order")
          .eq("entity_type", "guild").eq("entity_id", guildId).order("sort_order"),
        db.from("guild_membership_plans").select("badge_codes").eq("guild_id", guildId),
        db.from("entity_member_roles").select("entity_role_id, expires_at").eq("user_id", userId),
        db.from("guild_role_requests").select("id, entity_role_id, status, created_at").eq("guild_id", guildId).eq("user_id", userId),
      ]);
      const now = Date.now();
      const current = ((held ?? []) as { entity_role_id: string; expires_at: string | null }[]).filter((h) => !h.expires_at || Date.parse(h.expires_at) > now);
      return {
        roles: (roles ?? []) as GuildBadgeForMe[],
        planCodes: new Set(((plans ?? []) as { badge_codes: string[] | null }[]).flatMap((p) => p.badge_codes ?? [])),
        held: new Set(current.map((h) => h.entity_role_id)),
        ends: new Map(current.filter((h) => h.expires_at).map((h) => [h.entity_role_id, h.expires_at as string])),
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
    <section className="space-y-3" aria-labelledby="guild-badges-title">
      <header className="space-y-1">
        <h2 id="guild-badges-title" className="font-display text-lg font-semibold">{t("joinGuild.guildBadges.title", { guild: guildName })}</h2>
        <p className="text-sm text-muted-foreground">{t("joinGuild.guildBadges.hint")}</p>
      </header>
      {badgesByFamily(data.roles).map(({ family, badges }) => (
        <div key={family ?? "none"} className="space-y-1.5">
          <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t(`guildBadges.families.${family ?? "none"}`)}</h3>
          <ul className="divide-y divide-border rounded-xl border border-border bg-card">
            {badges.map((r) => {
              const state = badgeForMe(r, data.held, data.requests, data.planCodes);
              const pending = data.requests.find((q) => q.entity_role_id === r.id && q.status === "pending");
              const end = data.ends.get(r.id);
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
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 text-xs text-muted-foreground">
                      {state === "held" && (
                        <>
                          <Badge>{t("roleRequests.held")}</Badge>
                          {end && <span>{t("joinGuild.mine.until", { date: new Date(end).toLocaleDateString(i18n.language) })}</span>}
                        </>
                      )}
                      {state === "viaPlan" && <span>{t("joinGuild.guildBadges.viaPlan")}</span>}
                      {state === "byGuild" && (
                        <>
                          <span>{t("joinGuild.guildBadges.byGuild")}</span>
                          <WriteToGuild guildId={guildId} guildName={guildName} prefill={t("guildInbox.askBadge", { badge: r.name })}
                            trigger={(open) => <Button size="sm" variant="ghost" className="h-7 px-2" onClick={open}>{t("guildInbox.askShort")}</Button>} />
                        </>
                      )}
                      {state === "pending" && (
                        <>
                          <Badge variant="outline">{t("roleRequests.pending")}</Badge>
                          <Button size="sm" variant="ghost" disabled={busy === r.id} onClick={() => cancel(pending!.id, r.id)}>{t("roleRequests.cancel")}</Button>
                        </>
                      )}
                      {(state === "open" || state === "refused") && asking !== r.id && (
                        <>
                          {state === "refused" && <Badge variant="outline">{t("roleRequests.refusedState")}</Badge>}
                          {canAsk
                            ? <Button size="sm" variant="outline" onClick={() => { setAsking(r.id); setMessage(""); }}>{t(state === "refused" ? "roleRequests.askAgain" : "roleRequests.ask")}</Button>
                            : <span>{t("joinGuild.guildBadges.joinToAsk")}</span>}
                        </>
                      )}
                    </div>
                  </div>
                  {r.requires_dues && state !== "held" && state !== "viaPlan" && <p className="text-xs text-muted-foreground">{t("roleRequests.needsDues")}</p>}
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
        </div>
      ))}
    </section>
  );
}
