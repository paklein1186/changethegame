export const HOME_GUILD_FAVORITE_TARGET = 3;
export const HOME_TERRITORY_LIMIT = 6;

export interface TerritoryRecommendation {
  id: string;
  name: string;
  parent_name?: string | null;
  quests: number;
  entities: number;
  memoryContributions: number;
  topTopics: string[];
}

export interface TerritoryPreferences {
  topicNames: string[];
  territoryIds: string[];
  location?: string;
}

function normalized(value: string) {
  return value.trim().toLocaleLowerCase();
}

export function rankHomeTerritories<T extends TerritoryRecommendation>(
  territories: T[],
  preferences: TerritoryPreferences,
): T[] {
  const topicNames = new Set(preferences.topicNames.map(normalized));
  const attachedTerritories = new Set(preferences.territoryIds);
  const location = normalized(preferences.location ?? "");

  return territories
    .map((territory, index) => {
      const sharedTopics = territory.topTopics.filter((topic) => topicNames.has(normalized(topic))).length;
      const matchesLocation = location.length > 0 && [territory.name, territory.parent_name ?? ""]
        .some((name) => normalized(name).includes(location));
      const score =
        (attachedTerritories.has(territory.id) ? 1_000 : 0) +
        (matchesLocation ? 60 : 0) +
        sharedTopics * 30 +
        territory.quests * 3 +
        territory.entities * 2 +
        territory.memoryContributions;
      return { territory, score, index };
    })
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, HOME_TERRITORY_LIMIT)
    .map(({ territory }) => territory);
}

export interface GuildRecommendation {
  id: string;
  topicIds: string[];
  territoryIds: string[];
  memberCount: number;
}

export interface GuildPreferences {
  topicIds: string[];
  territoryIds: string[];
}

export function rankHomeGuilds<T extends GuildRecommendation>(
  guilds: T[],
  preferences: GuildPreferences,
): T[] {
  const topicIds = new Set(preferences.topicIds);
  const territoryIds = new Set(preferences.territoryIds);

  return guilds
    .map((guild, index) => {
      const sharedTopics = guild.topicIds.filter((id) => topicIds.has(id)).length;
      const sharedTerritories = guild.territoryIds.filter((id) => territoryIds.has(id)).length;
      const score = sharedTopics * 30 + sharedTerritories * 15 + Math.min(guild.memberCount, 5);
      return { guild, score, index };
    })
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map(({ guild }) => guild);
}

export function remainingGuildFavorites(followedCount: number): number {
  return Math.max(0, HOME_GUILD_FAVORITE_TARGET - Math.max(0, followedCount));
}

export interface OwnGuildOption {
  id: string;
  name: string;
  isMember: boolean;
}

/** Guilds a person can pin: members first, then followed, alphabetical, filtered by search. */
export function sortOwnGuildOptions<T extends OwnGuildOption>(guilds: T[], search = ""): T[] {
  const query = normalized(search);
  return guilds
    .filter((guild) => !query || normalized(guild.name).includes(query))
    .sort((a, b) => Number(b.isMember) - Number(a.isMember) || a.name.localeCompare(b.name));
}

export function canAddGuildFavorite(favoriteCount: number): boolean {
  return favoriteCount < HOME_GUILD_FAVORITE_TARGET;
}

export interface ProfileFillState {
  headline?: string | null;
  bio?: string | null;
  topicCount: number;
}

/** A profile is sparse — and gets the Pulse reminder — without a headline, a bio over 100 characters, or any topic. */
export function isProfileSparse(profile: ProfileFillState): boolean {
  return !profile.headline?.trim() || (profile.bio?.trim().length ?? 0) <= 100 || profile.topicCount === 0;
}

export interface PlacedTerritory { id: string; name: string; level?: string | null; latitude?: number | null; longitude?: number | null }
export interface NamedTopic { id: string; name: string }

export interface RelatedGuildCandidate {
  id: string;
  name: string;
  topics: NamedTopic[];
  territories: PlacedTerritory[];
  memberCount: number;
}

/** Ce qui rapproche une guilde suggérée : distance au plus près (km) et/ou thèmes en commun. */
export interface RelatedGuild<T> { guild: T; km: number | null; nearTerritory: string | null; sharedTopics: string[]; score: number }

// Pays, continents et « global » sont trop larges pour dire que deux lieux sont proches.
const TOO_BROAD = new Set(["NATIONAL", "CONTINENT", "GLOBAL", "OTHER"]);
export const RELATED_GUILD_MAX_KM = 80;
// Un thème porté par une grande partie des guildes (« Tiers-lieux ») ne rapproche personne.
const COMMON_TOPIC_SHARE = 0.4;

function located(t: PlacedTerritory): t is PlacedTerritory & { latitude: number; longitude: number } {
  return t.latitude != null && t.longitude != null && !TOO_BROAD.has((t.level ?? "").toUpperCase())
    && !(Number(t.latitude) === 0 && Number(t.longitude) === 0);
}

export function distanceKm(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }): number {
  const rad = Math.PI / 180;
  const dLat = (b.latitude - a.latitude) * rad;
  const dLng = (b.longitude - a.longitude) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/**
 * Guildes proches de celles qu'une personne a déjà (ou de son profil), à lui proposer de suivre :
 * proches sur le territoire (même territoire, ou à moins de 80 km) ou sur les thèmes (hors thèmes communs
 * à presque toutes les guildes). Les plus proches et les plus thématiquement liées d'abord.
 */
export function rankRelatedGuilds<T extends RelatedGuildCandidate>(
  candidates: T[],
  anchors: { territories: PlacedTerritory[]; topicIds: string[]; excludeIds: Iterable<string> },
  limit = 5,
): RelatedGuild<T>[] {
  const exclude = new Set(anchors.excludeIds);
  const pool = candidates.filter((g) => !exclude.has(g.id));
  const topicFreq = new Map<string, number>();
  pool.forEach((g) => new Set(g.topics.map((t) => t.id)).forEach((id) => topicFreq.set(id, (topicFreq.get(id) ?? 0) + 1)));
  const tooCommon = (id: string) => pool.length >= 5 && (topicFreq.get(id) ?? 0) / pool.length > COMMON_TOPIC_SHARE;
  const anchorTopics = new Set(anchors.topicIds.filter((id) => !tooCommon(id)));
  const anchorIds = new Set(anchors.territories.map((t) => t.id));
  const anchorPlaces = anchors.territories.filter(located);

  const ranked: RelatedGuild<T>[] = [];
  for (const guild of pool) {
    let km: number | null = null;
    let nearTerritory: string | null = null;
    for (const t of guild.territories) {
      if (anchorIds.has(t.id) && !TOO_BROAD.has((t.level ?? "").toUpperCase())) { km = 0; nearTerritory = t.name; break; }
      if (!located(t)) continue;
      for (const a of anchorPlaces) {
        const d = distanceKm(a, t);
        if (d <= RELATED_GUILD_MAX_KM && (km === null || d < km)) { km = d; nearTerritory = t.name; }
      }
    }
    const sharedTopics = guild.topics.filter((t) => anchorTopics.has(t.id)).map((t) => t.name);
    if (km === null && sharedTopics.length === 0) continue;
    const score = (km !== null ? 40 * (1 - km / RELATED_GUILD_MAX_KM) + 20 : 0) + 25 * sharedTopics.length + Math.min(guild.memberCount, 5);
    ranked.push({ guild, km: km === null ? null : Math.round(km), nearTerritory, sharedTopics, score });
  }
  return ranked.sort((a, b) => b.score - a.score || a.guild.name.localeCompare(b.guild.name)).slice(0, limit);
}
