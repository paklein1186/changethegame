import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ClipboardCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { entityPath } from "@/lib/entityLinks";

interface Entity { type: "GUILD" | "COMPANY"; id: string; name: string; number: string | null; territory: string | null; scale: string | null }
interface Request { kind: "badge" | "entity"; id: string; person: string; what: string; entities: Entity[]; canDecide: boolean }

/**
 * Demandes nées des packs : badges à valider et fiches à réclamer (guilde), personnes qui demandent à rejoindre une
 * organisation ou un lieu (son responsable). N'apparaît que s'il y en a ; la base vérifie qui peut décider.
 */
export function PackRequestsPanel({ entityType, entityId }: { entityType: "GUILD" | "COMPANY"; entityId: string }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const db = supabase as any; // tables de l'étape 4, absentes des types générés
  const [busyId, setBusyId] = useState<string | null>(null);
  const isGuild = entityType === "GUILD";

  const { data: requests = [], refetch } = useQuery({
    queryKey: ["pack-requests", entityType, entityId],
    queryFn: async (): Promise<Request[]> => {
      const columns = "id, guild_id, user_id, plan_code, entity_type, entity_id, territory_scale, claim, claim_status, notified_at, territories(name)";
      const [badgeRows, ours, toJoin, roles, plans] = await Promise.all([
        isGuild ? db.from("guild_badge_validations").select("id, user_id, badge_code").eq("guild_id", entityId).eq("status", "pending").order("created_at") : { data: [] },
        isGuild ? db.from("guild_pack_entities").select(columns).eq("guild_id", entityId) : { data: [] },
        db.from("guild_pack_entities").select(columns).eq("entity_type", entityType).eq("entity_id", entityId).eq("claim", "join"),
        isGuild ? db.from("entity_roles").select("code, name").eq("entity_type", "guild").eq("entity_id", entityId) : { data: [] },
        isGuild ? db.from("guild_membership_plans").select("code, badge_codes").eq("guild_id", entityId) : { data: [] },
      ]);
      const badges = (badgeRows.data ?? []) as any[];
      const packs = [...new Map([...(ours.data ?? []), ...(toJoin.data ?? [])].map((r: any) => [r.id, r])).values()] as any[];
      // Seules les demandes envoyées (pack payé) attendent une réponse.
      const pending = packs.filter((r) => r.claim_status === "pending" && r.notified_at);
      if (!badges.length && !pending.length) return [];

      const people = [...new Set([...badges, ...pending].map((r) => r.user_id as string))];
      const idsOf = (type: string) => [...new Set(packs.filter((r) => r.entity_type === type).map((r) => r.entity_id as string))];
      const [profiles, guilds, companies, links] = await Promise.all([
        supabase.from("profiles").select("user_id, name").in("user_id", people),
        db.from("guilds").select("id, name").in("id", idsOf("GUILD")),
        db.from("companies").select("id, name, registration_number").in("id", idsOf("COMPANY")),
        isGuild ? db.from("guild_entity_links").select("entity_id, ends_at").eq("guild_id", entityId).eq("status", "validated") : { data: [] },
      ]);
      const nameOf = new Map((profiles.data ?? []).map((p) => [p.user_id, p.name] as const));
      const entityOf = new Map([...(guilds.data ?? []), ...(companies.data ?? [])].map((e: any) => [e.id as string, e]));
      const linked = new Set(((links.data ?? []) as any[]).filter((l) => !l.ends_at || Date.parse(l.ends_at) > Date.now()).map((l) => l.entity_id as string));
      const describe = (r: any): Entity => ({
        type: r.entity_type, id: r.entity_id, name: entityOf.get(r.entity_id)?.name ?? "", number: entityOf.get(r.entity_id)?.registration_number ?? null,
        territory: r.territories?.name ?? null, scale: r.territory_scale ?? null,
      });
      const givesBadge = (plan: string, badge: string) => ((plans.data ?? []) as any[]).some((p) => p.code === plan && (p.badge_codes ?? []).includes(badge));
      const roleName = new Map(((roles.data ?? []) as any[]).map((r) => [r.code as string, r.name as string]));
      return [
        ...badges.map((b): Request => ({
          kind: "badge", id: b.id, person: nameOf.get(b.user_id) ?? "", what: t("packRequests.badge", { badge: roleName.get(b.badge_code) ?? b.badge_code }),
          entities: packs.filter((r) => r.guild_id === entityId && r.user_id === b.user_id && givesBadge(r.plan_code, b.badge_code)).map(describe), canDecide: true,
        })),
        ...pending.map((r): Request => ({
          kind: "entity", id: r.id, person: nameOf.get(r.user_id) ?? "", what: t(`packRequests.${r.claim}`), entities: [describe(r)],
          // « Rejoindre » revient au responsable ; la coordination peut aussi répondre si l'entité est déjà reliée à la guilde.
          canDecide: r.claim === "claim" || (r.entity_type === entityType && r.entity_id === entityId) || linked.has(r.entity_id),
        })),
      ];
    },
  });
  if (!requests.length) return null;

  const decide = async (r: Request, accept: boolean) => {
    if (!accept && !window.confirm(t("packRequests.confirmRefuse", { person: r.person }))) return;
    setBusyId(r.id);
    const { error } = await db.rpc("decide_pack_request", { p_kind: r.kind, p_id: r.id, p_accept: accept });
    setBusyId(null);
    if (error) toast.error(t(`packRequests.errors.${error.message}`, { defaultValue: t("packRequests.errors.other") }));
    else toast.success(t(accept ? "packRequests.accepted" : "packRequests.refused"));
    refetch();
    qc.invalidateQueries({ queryKey: ["entity-links"] });
  };

  return (
    <section className="max-w-2xl space-y-3">
      <header>
        <h2 className="flex items-center gap-2 font-display text-lg font-semibold"><ClipboardCheck className="h-5 w-5 text-primary" /> {t("packRequests.title")}</h2>
        <p className="text-sm text-muted-foreground">{t("packRequests.hint")}</p>
      </header>
      <ul className="divide-y divide-border">
        {requests.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
            <div className="min-w-0 flex-1 basis-56 text-sm">
              <p><span className="font-medium">{r.person}</span> · {r.what}</p>
              {!r.entities.length && <p className="text-xs text-muted-foreground">{t("packRequests.noEntity")}</p>}
              {r.entities.map((e) => (
                <p key={`${e.type}:${e.id}`} className="text-xs text-muted-foreground">
                  <Link to={entityPath(e.type, e.id)} className="underline underline-offset-2 hover:text-primary">{e.name}</Link>
                  {[e.number, e.territory, e.scale && t(`joinGuild.territory.scales.${e.scale}`)].filter(Boolean).map((x) => ` · ${x}`).join("")}
                </p>
              ))}
            </div>
            {r.canDecide ? (
              <div className="flex gap-1">
                <Button size="sm" disabled={busyId === r.id} onClick={() => decide(r, true)}>{t("packRequests.accept")}</Button>
                <Button size="sm" variant="ghost" disabled={busyId === r.id} onClick={() => decide(r, false)}>{t("packRequests.refuse")}</Button>
              </div>
            ) : <span className="text-xs text-muted-foreground">{t("packRequests.waiting")}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}
