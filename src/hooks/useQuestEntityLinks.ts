import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { QuestEntityLink, QuestLinkDecision, QuestLinkState } from "@/lib/questLinks";

export type QuestLinksScope = { questId: string } | { entityType: "GUILD" | "COMPANY"; entityId: string };

const scopeKey = (s: QuestLinksScope) => ("questId" in s ? ["quest", s.questId] : [s.entityType, s.entityId]);

/**
 * Les entités liées à une quête, ou les quêtes qui nomment une entité, avec l'état de chaque lien (quest_entity_links).
 * Tant que la base n'a pas la fonction (migration 20270118110000 pas encore appliquée), la table directement, sans
 * l'état « non confirmé » : un registre de quête ne doit pas sembler vide pendant ce temps.
 */
export async function fetchQuestEntityLinks(scope: QuestLinksScope): Promise<QuestEntityLink[]> {
  const db = supabase as any;
  const args = "questId" in scope ? { _quest_id: scope.questId } : { _entity_type: scope.entityType, _entity_id: scope.entityId };
  const { data, error } = await db.rpc("quest_entity_links", args);
  if (!error) return (data ?? []) as QuestEntityLink[];
  if (error.code !== "PGRST202") throw error;

  let q = db.from("guild_entity_links").select("id, quest_id, entity_type, entity_id, link_type, status, requested_by, ends_at, created_at")
    .not("quest_id", "is", null).order("created_at");
  q = "questId" in scope ? q.eq("quest_id", scope.questId) : q.eq("entity_type", scope.entityType).eq("entity_id", scope.entityId);
  const { data: rows, error: e2 } = await q;
  if (e2) throw e2;
  const links = (rows ?? []) as Record<string, any>[];
  const ids = (type: string) => [...new Set(links.filter((l) => l.entity_type === type).map((l) => l.entity_id as string))];
  const questIds = [...new Set(links.map((l) => l.quest_id as string))];
  const [g, c, qs] = await Promise.all([
    ids("GUILD").length ? db.from("guilds").select("id, name, logo_url").in("id", ids("GUILD")) : { data: [] },
    ids("COMPANY").length ? db.from("companies").select("id, name, logo_url").in("id", ids("COMPANY")) : { data: [] },
    questIds.length ? db.from("quests").select("id, title").in("id", questIds) : { data: [] },
  ]);
  const named = new Map<string, { name: string; logo_url: string | null }>([...(g.data ?? []), ...(c.data ?? [])].map((x: any) => [x.id, x]));
  const titles = new Map<string, string>((qs.data ?? []).map((x: any) => [x.id, x.title]));
  return links.flatMap((l) => {
    const n = named.get(l.entity_id);
    if (!n) return [];
    const ended = l.status === "validated" && !!l.ends_at && Date.parse(l.ends_at) <= Date.now();
    return [{
      link_id: l.id, quest_id: l.quest_id, quest_title: titles.get(l.quest_id) ?? null, entity_type: l.entity_type,
      entity_id: l.entity_id, name: n.name, logo_url: n.logo_url, link_type: l.link_type,
      state: (ended ? "ended" : l.status) as QuestLinkState, requested_by: l.requested_by, created_at: l.created_at,
    }];
  });
}

export function useQuestEntityLinks(scope: QuestLinksScope | null) {
  return useQuery({
    queryKey: ["quest-entity-links", ...(scope ? scopeKey(scope) : [])],
    enabled: !!scope && ("questId" in scope ? !!scope.questId : !!scope.entityId),
    staleTime: 60_000,
    queryFn: () => (scope ? fetchQuestEntityLinks(scope) : Promise.resolve([])),
  });
}

/** Accepter ou refuser un lien de quête (decide_guild_link : la base vérifie le côté de la personne). */
export function useDecideQuestLink() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (p: { linkId: string; action: QuestLinkDecision }) => {
      const { error } = await (supabase as any).rpc("decide_guild_link", { p_link_id: p.linkId, p_action: p.action });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["quest-entity-links"] });
      qc.invalidateQueries({ queryKey: ["guild-network"] });
      qc.invalidateQueries({ queryKey: ["home-pending-actions"] });
    },
  });
}
