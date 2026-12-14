/**
 * Le réseau d'une guilde (onglet « Réseau », demande de PA du 2026-12-14) : les lignes de guild_network() regroupées
 * pour l'écran. Une structure nommée plusieurs fois (membre du réseau, partenaire d'une quête, partenariat…) n'a
 * qu'une carte, rangée dans sa section la plus proche de la guilde, avec un rôle par lien.
 */

export type NetworkSection = "holder" | "member" | "partner" | "territorial" | "belongs_to";
export type NetworkEntityType = "GUILD" | "COMPANY" | "TERRITORY";

export interface GuildNetworkRow {
  section: NetworkSection | "person";
  relation: string | null;
  entity_type: NetworkEntityType | "USER";
  entity_id: string;
  name: string | null;
  logo_url: string | null;
  kind: string | null;
  awaiting_claim: boolean | null;
  link_status: string | null;
  quest_id: string | null;
  quest_title: string | null;
  via: "own_quest" | "their_quest" | null;
}

export interface NetworkRole {
  relation: string;
  questId: string | null;
  questTitle: string | null;
  via: "own_quest" | "their_quest" | null;
  /** Lien de quête vers une fiche sans gestionnaire : personne n'a encore pu le confirmer (link_status « unconfirmed »). */
  unconfirmed: boolean;
}

export interface NetworkStructure {
  type: NetworkEntityType;
  id: string;
  name: string;
  logoUrl: string | null;
  kind: string | null;
  /** Fiche sans gestionnaire : ajoutée par le réseau, à confirmer par la structure. */
  toConfirm: boolean;
  section: NetworkSection;
  roles: NetworkRole[];
  /** Relié par une quête ou un partenariat, sans être membre du réseau : un admin peut l'y ajouter. */
  canJoinNetwork: boolean;
}

export interface NetworkPerson {
  userId: string;
  name: string;
  avatarUrl: string | null;
  quests: { id: string; title: string }[];
}

/** La section la plus proche de la guilde l'emporte. */
export const NETWORK_SECTIONS: NetworkSection[] = ["holder", "member", "partner", "territorial", "belongs_to"];

const sameRole = (a: NetworkRole, b: NetworkRole) =>
  a.relation === b.relation && a.questId === b.questId && a.via === b.via;

export function groupGuildNetwork(rows: GuildNetworkRow[], memberIds: Iterable<string> = []) {
  const structures = new Map<string, NetworkStructure & { sections: Set<NetworkSection> }>();
  const people = new Map<string, NetworkPerson>();
  const members = new Set(memberIds);

  for (const row of rows) {
    if (!row.entity_id || !row.name) continue;
    if (row.section === "person") {
      if (row.entity_type !== "USER" || members.has(row.entity_id)) continue;
      const person = people.get(row.entity_id) ?? { userId: row.entity_id, name: row.name, avatarUrl: row.logo_url, quests: [] };
      if (row.quest_id && !person.quests.some((q) => q.id === row.quest_id)) {
        person.quests.push({ id: row.quest_id, title: row.quest_title ?? "" });
      }
      people.set(row.entity_id, person);
      continue;
    }
    if (row.entity_type === "USER" || !NETWORK_SECTIONS.includes(row.section)) continue;
    const key = `${row.entity_type}:${row.entity_id}`;
    const card = structures.get(key) ?? {
      type: row.entity_type, id: row.entity_id, name: row.name, logoUrl: row.logo_url, kind: row.kind,
      toConfirm: false, section: row.section, roles: [], canJoinNetwork: false, sections: new Set<NetworkSection>(),
    };
    card.sections.add(row.section);
    card.toConfirm = card.toConfirm || row.awaiting_claim === true;
    const role: NetworkRole = {
      relation: row.relation ?? row.section, questId: row.quest_id, questTitle: row.quest_title, via: row.via,
      unconfirmed: !!row.quest_id && row.link_status === "unconfirmed",
    };
    if (!card.roles.some((r) => sameRole(r, role))) card.roles.push(role);
    structures.set(key, card);
  }

  const cards: NetworkStructure[] = [...structures.values()].map(({ sections, ...card }) => {
    const section = NETWORK_SECTIONS.find((s) => sections.has(s)) ?? card.section;
    const inNetwork = sections.has("holder") || sections.has("member");
    return {
      ...card,
      section,
      // Les rôles de guilde avant ceux des quêtes, pour lire d'abord ce que la structure est pour le réseau.
      roles: [...card.roles].sort((a, b) => Number(!!a.questId) - Number(!!b.questId)),
      canJoinNetwork: section === "partner" && !inNetwork && card.type !== "TERRITORY",
    };
  }).sort((a, b) => a.name.localeCompare(b.name, "fr"));

  return {
    sections: NETWORK_SECTIONS
      .map((key) => ({ key, items: cards.filter((c) => c.section === key) }))
      .filter((s) => s.items.length > 0),
    structureCount: cards.length,
    people: [...people.values()].sort((a, b) => a.name.localeCompare(b.name, "fr")),
  };
}

export const networkEntityPath = (type: NetworkEntityType, id: string): string =>
  ({ GUILD: "/guilds/", COMPANY: "/companies/", TERRITORY: "/territories/" })[type] + id;
