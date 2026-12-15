/**
 * Ce qu'une carte de guilde affiche dans la liste (Explorer → Guildes) : seulement ce qui distingue
 * une guilde des autres. Le motif de couverture par défaut reste dans la présentation, pas de logo généré au hasard, pas de phrase type,
 * pas de « 0 membres », pas de thème que toutes les cartes affichées partagent déjà.
 */

export interface GuildCardTerritory { id: string; name: string; level?: string | null; is_primary?: boolean | null }
export interface GuildCardTopic { id: string; name: string }

export interface GuildCardSource {
  name: string;
  description?: string | null;
  banner_url?: string | null;
  logo_url?: string | null;
  is_physical_place?: boolean | null;
  auto_created_by_agent_id?: string | null;
  claim_origin_company_id?: string | null;
  claimed_at?: string | null;
  guild_topics?: { topics?: GuildCardTopic | null }[] | null;
  guild_territories?: { is_primary?: boolean | null; territories?: Omit<GuildCardTerritory, "is_primary"> | null }[] | null;
  guild_members?: unknown[] | null;
  join_policy?: string | null;
}

export interface GuildCardView {
  /** Image de couverture réelle, sinon null : la présentation utilise son motif par défaut. */
  coverUrl: string | null;
  /** Logo réel, sinon null : la carte affiche alors les initiales. */
  logoUrl: string | null;
  initials: string;
  isPlace: boolean;
  /** Commune puis territoire plus large, au plus deux noms. */
  location: string[];
  description: string;
  topics: GuildCardTopic[];
  hiddenTopicCount: number;
  /** Fiche créée par un agent externe, ou issue d'une organisation sans responsable, que personne n'a encore revendiquée. */
  unclaimedImport: boolean;
  memberCount: number;
  /** La description se lit sans compte (guilde ouverte ou sur candidature). */
  descriptionPublic: boolean;
}

// Logos attribués automatiquement à la création d'une guilde : des formes au hasard, pas une identité.
const GENERATED_LOGO = /api\.dicebear\.com/i;

// Phrase provisoire écrite par la synchronisation d'un agent quand le lieu n'a pas encore de présentation.
// Les fiches revendiquées gardent leur ancienne description : on la retire à l'affichage.
const PLACEHOLDER = /\s*Fiche en cours de complétion sur [^\n]*?(?:disponible\.|$)/g;

// Du plus précis au plus large : la commune d'abord, le pays en dernier.
const LEVEL_RANK: Record<string, number> = { LOCALITY: 0, TOWN: 0, PROVINCE: 1, BIOREGION: 2, REGION: 2, OTHER: 3, NATIONAL: 4, CONTINENT: 5, GLOBAL: 6 };

/**
 * Une guilde ouverte (`OPEN`) ou sur candidature (`APPROVAL_REQUIRED`) se présente à tous : sa description se lit
 * sans compte, sur sa page comme dans Explorer. Sur invitation, elle reste floutée pour les visiteurs
 * (décision de PA du 2026-12-11).
 */
export function guildDescriptionIsPublic(joinPolicy: string | null | undefined): boolean {
  return joinPolicy !== "INVITE_ONLY";
}

export function realLogo(url: string | null | undefined): string | null {
  return url && !GENERATED_LOGO.test(url) ? url : null;
}

export function guildInitials(name: string): string {
  const words = name.replace(/[^\p{L}\p{N}\s'’-]/gu, " ").split(/[\s'’-]+/).filter((w) => /\p{L}|\p{N}/u.test(w));
  // Les petits mots (« Le », « de », « asbl ») n'identifient pas la guilde quand il y en a d'autres.
  const meaningful = words.filter((w) => !/^(le|la|les|l|de|des|du|d|et|the|of|asbl|aisbl|sa|srl|sprl|scrl|sc|vzw|ong)$/i.test(w));
  const pick = (meaningful.length ? meaningful : words).slice(0, 2);
  return pick.map((w) => w[0]).join("").toUpperCase() || "?";
}

export function cleanDescription(text: string | null | undefined): string {
  return (text ?? "").replace(PLACEHOLDER, "").replace(/\n{3,}/g, "\n\n").trim();
}

export function guildLocation(
  rows: GuildCardSource["guild_territories"],
  label: (t: Omit<GuildCardTerritory, "is_primary">) => string = (t) => t.name,
): string[] {
  const list: GuildCardTerritory[] = [];
  for (const r of rows ?? []) if (r.territories?.name) list.push({ ...r.territories, name: label(r.territories) || r.territories.name, is_primary: r.is_primary });
  const rank = (t: GuildCardTerritory) => (t.is_primary ? -1 : LEVEL_RANK[(t.level ?? "").toUpperCase()] ?? 1);
  const sorted = [...list].sort((a, b) => rank(a) - rank(b));
  const names: string[] = [];
  for (const t of sorted) if (!names.includes(t.name)) names.push(t.name);
  return names.slice(0, 2);
}

/** Thèmes que toutes les cartes affichées partagent (à partir de 4 cartes) : les répéter n'apprend rien. */
export function sharedTopicIds(guilds: GuildCardSource[]): Set<string> {
  if (guilds.length < 4) return new Set();
  const sets = guilds.map((g) => new Set((g.guild_topics ?? []).map((gt) => gt.topics?.id).filter(Boolean) as string[]));
  return new Set([...sets[0]].filter((id) => sets.every((s) => s.has(id))));
}

/**
 * Une guilde à revendiquer : importée par un agent, ou issue d'une organisation sans responsable
 * (`admin_company_to_guild`, `claim_origin_company_id`), tant que personne ne l'a revendiquée. Même règle que
 * `claim_auto_guild` et `entity_awaiting_claim` dans la base.
 */
export function guildAwaitingClaim(guild: {
  auto_created_by_agent_id?: string | null;
  claim_origin_company_id?: string | null;
  claimed_at?: string | null;
}): boolean {
  return (!!guild.auto_created_by_agent_id || !!guild.claim_origin_company_id) && !guild.claimed_at;
}

export function guildCardView(
  guild: GuildCardSource,
  opts: {
    hideTopicIds?: Iterable<string>;
    maxTopics?: number;
    territoryLabel?: (t: Omit<GuildCardTerritory, "is_primary">) => string;
    /** Nombre public (`guild_member_counts`) quand la liste des membres n'est pas lisible, pour un visiteur. */
    memberCount?: number;
  } = {},
): GuildCardView {
  const hide = new Set(opts.hideTopicIds ?? []);
  const maxTopics = opts.maxTopics ?? 4;
  const unclaimedImport = guildAwaitingClaim(guild);
  const logo = realLogo(guild.logo_url);
  // Pour un lieu importé, le « logo » est la photo du lieu : elle sert de couverture.
  const photoAsCover = !guild.banner_url && !!logo && !!guild.auto_created_by_agent_id && !!guild.is_physical_place;
  const topics = (guild.guild_topics ?? []).map((gt) => gt.topics).filter((t): t is GuildCardTopic => !!t && !hide.has(t.id));
  return {
    coverUrl: guild.banner_url || (photoAsCover ? logo : null),
    logoUrl: photoAsCover ? null : logo,
    initials: guildInitials(guild.name),
    isPlace: !!guild.is_physical_place,
    location: guildLocation(guild.guild_territories, opts.territoryLabel),
    description: cleanDescription(guild.description),
    topics: topics.slice(0, maxTopics),
    hiddenTopicCount: Math.max(0, topics.length - maxTopics),
    unclaimedImport,
    memberCount: opts.memberCount ?? guild.guild_members?.length ?? 0,
    descriptionPublic: guildDescriptionIsPublic(guild.join_policy),
  };
}
