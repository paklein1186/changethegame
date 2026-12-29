/**
 * Guildes tenues pour Pi (fiches à reprendre, 20270119590000) : l'intendant reste créateur en base, mais elles ne
 * sont pas les siennes. Son profil ne les montre pas (stewarded_guild_ids, 20270119690000).
 */

/** Les identifiants rendus par stewarded_guild_ids (SETOF uuid : des chaînes, ou des objets à une clé selon le client). */
export function stewardedIdsFrom(data: unknown): string[] {
  if (!Array.isArray(data)) return [];
  return data
    .map((g) => (typeof g === "object" && g !== null ? Object.values(g)[0] : g))
    .filter((g): g is string => typeof g === "string" && g.length > 0);
}

/** Les adhésions du profil sans les guildes tenues pour Pi. */
export function withoutStewardedGuilds<T extends { guildId?: string }>(guilds: T[], stewarded: string[]): T[] {
  if (stewarded.length === 0) return guilds;
  const set = new Set(stewarded);
  return guilds.filter((g) => !g.guildId || !set.has(g.guildId));
}
