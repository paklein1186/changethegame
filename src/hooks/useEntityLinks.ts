import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { LINK_COLUMNS, linkSide, otherEnd, type EntityLink, type LinkAction, type LinkEntityType, type LinkSide, type LinkType } from "@/lib/entityLinks";

export interface ResolvedLink extends EntityLink {
  side: LinkSide;
  other: { type: LinkEntityType; id: string; name: string; logo_url: string | null };
}

type Named = { id: string; name: string; logo_url: string | null };

/** Liens d'une guilde ou d'une organisation, des deux côtés. Une entité illisible ou supprimée n'apparaît pas. */
export function useEntityLinks(entityType: "GUILD" | "COMPANY", entityId: string) {
  return useQuery({
    queryKey: ["entity-links", entityType, entityId],
    enabled: !!entityId,
    queryFn: async (): Promise<ResolvedLink[]> => {
      const asEntity = `and(entity_type.eq.${entityType},entity_id.eq.${entityId})`;
      const { data, error } = await (supabase as any).from("guild_entity_links").select(LINK_COLUMNS)
        .is("quest_id", null) // liens de la guilde seulement : ceux d'une quête vivent dans son registre
        .or(entityType === "GUILD" ? `guild_id.eq.${entityId},${asEntity}` : asEntity)
        .order("created_at");
      if (error) throw error;
      const links = ((data ?? []) as EntityLink[]).map((link) => {
        const side = linkSide(link, entityType, entityId);
        return { ...link, side, end: otherEnd(link, side) };
      });
      const names = new Map<string, Named>();
      await Promise.all((["GUILD", "COMPANY", "TERRITORY"] as const).map(async (type) => {
        const ids = [...new Set(links.filter((l) => l.end.type === type).map((l) => l.end.id))];
        if (!ids.length) return;
        const table = { GUILD: "guilds", COMPANY: "companies", TERRITORY: "territories" }[type];
        const { data: rows } = await (supabase as any).from(table).select("id, name, logo_url").in("id", ids).eq("is_deleted", false);
        for (const row of (rows ?? []) as Named[]) names.set(`${type}:${row.id}`, row);
      }));
      return links.flatMap(({ end, ...link }) => {
        const named = names.get(`${end.type}:${end.id}`);
        return named ? [{ ...link, other: { type: end.type, id: end.id, name: named.name, logo_url: named.logo_url } }] : [];
      });
    },
  });
}

export function useRequestLink() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (p: { guildId: string; entityType: LinkEntityType; entityId: string; linkType: LinkType }) => {
      const { data, error } = await (supabase as any).rpc("request_guild_link", {
        p_guild_id: p.guildId, p_entity_type: p.entityType, p_entity_id: p.entityId, p_link_type: p.linkType,
      });
      if (error) throw error;
      return data as "pending" | "validated";
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["entity-links"] }),
  });
}

export function useDecideLink() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (p: { id: string; action: LinkAction }) => {
      const { error } = await (supabase as any).rpc("decide_guild_link", { p_link_id: p.id, p_action: p.action });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["entity-links"] }),
  });
}
