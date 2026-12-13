/** Liens qui rattachent une organisation, un lieu, une guilde ou un territoire à une guilde (table guild_entity_links). */
export type LinkEntityType = "GUILD" | "COMPANY" | "TERRITORY";
export type LinkType = "member" | "territorial_support" | "network_place" | "holder";

export interface EntityLink {
  id: string;
  guild_id: string;
  entity_type: LinkEntityType;
  entity_id: string;
  link_type: LinkType;
  status: "pending" | "validated" | "suspended";
  requested_by: "guild" | "entity";
  ends_at: string | null;
  from_pack: boolean;
}

export type LinkState = "pending" | "validated" | "suspended" | "ended";
export type LinkAction = "accept" | "suspend" | "resume" | "remove";
export type LinkSide = "guild" | "entity";

/** Les colonnes lisibles : qui paie et avec quelle formule reste côté serveur. */
export const LINK_COLUMNS = "id, guild_id, entity_type, entity_id, link_type, status, requested_by, ends_at, from_pack";

/** Un territoire ne peut être que soutenu ; seule une organisation peut être la structure porteuse d'une guilde. */
export const linkTypesFor = (entityType: LinkEntityType): LinkType[] =>
  entityType === "TERRITORY" ? ["territorial_support"]
    : entityType === "COMPANY" ? ["member", "holder", "network_place", "territorial_support"]
    : ["member", "network_place", "territorial_support"];

export type LinkGroupKey = "holder" | "inside" | "carries" | "belongsTo";

/**
 * Les groupes d'une page : la structure porteuse d'abord, à part (ce n'est pas un membre, PA, 2026-12-13), puis les
 * entités rattachées ; côté organisation, la communauté qu'elle porte avant les guildes dont elle fait partie.
 */
export function linkGroups<L extends { side: LinkSide; link_type: LinkType }>(links: L[]): { key: LinkGroupKey; items: L[] }[] {
  const holder = (l: L) => l.link_type === "holder";
  return ([
    { key: "holder", items: links.filter((l) => l.side === "guild" && holder(l)) },
    { key: "inside", items: links.filter((l) => l.side === "guild" && !holder(l)) },
    { key: "carries", items: links.filter((l) => l.side === "entity" && holder(l)) },
    { key: "belongsTo", items: links.filter((l) => l.side === "entity" && !holder(l)) },
  ] as { key: LinkGroupKey; items: L[] }[]).filter((g) => g.items.length > 0);
}

export const linkState = (link: Pick<EntityLink, "status" | "ends_at">, now = Date.now()): LinkState =>
  link.status === "validated" && link.ends_at && new Date(link.ends_at).getTime() <= now ? "ended" : link.status;

/** Le côté depuis lequel une entité regarde ce lien. */
export const linkSide = (link: Pick<EntityLink, "guild_id">, entityType: "GUILD" | "COMPANY", entityId: string): LinkSide =>
  entityType === "GUILD" && link.guild_id === entityId ? "guild" : "entity";

/** Les mêmes règles que decide_guild_link dans la base, qui a le dernier mot. */
export function linkActions(link: Pick<EntityLink, "status" | "requested_by" | "from_pack">, side: LinkSide): LinkAction[] {
  const actions: LinkAction[] = [];
  if (link.status === "pending" && link.requested_by !== side) actions.push("accept");
  if (side === "guild" && link.status === "validated") actions.push("suspend");
  if (side === "guild" && link.status === "suspended") actions.push("resume");
  if (!link.from_pack && (side === "guild" || link.status !== "suspended")) actions.push("remove");
  return actions;
}

/** L'autre bout du lien, vu depuis un côté. */
export const otherEnd = (link: Pick<EntityLink, "guild_id" | "entity_type" | "entity_id">, side: LinkSide): { type: LinkEntityType; id: string } =>
  side === "guild" ? { type: link.entity_type, id: link.entity_id } : { type: "GUILD", id: link.guild_id };

export const entityPath = (type: LinkEntityType, id: string): string =>
  ({ GUILD: "/guilds/", COMPANY: "/companies/", TERRITORY: "/territories/" })[type] + id;
