/**
 * Classement des territoires par niveau (PA, 2026-12-13) : un pays se compare à des pays, une ville à des villes.
 * Mélangés, l'Europe passait devant Joigny parce qu'elle additionne tout ce qu'elle contient. Les niveaux sans pair
 * (continent, global, autre) sortent du classement.
 */
export type RankGroup = "local" | "province" | "region" | "country" | "bioregion";

export const RANK_GROUPS: RankGroup[] = ["local", "province", "region", "country", "bioregion"];

const GROUP_OF_LEVEL: Record<string, RankGroup> = {
  TOWN: "local",
  LOCALITY: "local",
  PROVINCE: "province",
  REGION: "region",
  NATIONAL: "country",
  BIOREGION: "bioregion",
};

export function rankGroupOf(level: string | null | undefined): RankGroup | null {
  return GROUP_OF_LEVEL[String(level ?? "").toUpperCase()] ?? null;
}

/** Les groupes qui ont au moins un territoire classé, dans l'ordre des onglets. */
export function groupsWithEntries<T extends { level: string | null }>(entries: T[]): RankGroup[] {
  const present = new Set(entries.map((e) => rankGroupOf(e.level)));
  return RANK_GROUPS.filter((g) => present.has(g));
}

/** Les territoires d'un groupe, déjà triés par score, limités aux premiers. */
export function entriesOfGroup<T extends { level: string | null; value: number }>(entries: T[], group: RankGroup, limit = 10): T[] {
  return entries
    .filter((e) => rankGroupOf(e.level) === group)
    .sort((a, b) => b.value - a.value)
    .slice(0, limit);
}

/** L'onglet ouvert d'abord : villes et villages s'il y en a, sinon le premier groupe présent. */
export function defaultGroup(groups: RankGroup[]): RankGroup {
  return groups.includes("local") ? "local" : groups[0] ?? "local";
}
