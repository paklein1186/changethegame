/**
 * Guildes et organisations tenues pour Pi (fiches à reprendre, 20270119590000 et 20270119710000) : l'intendant reste
 * créateur ou owner en base, mais elles ne sont pas les siennes. Son profil ne les montre pas, ni les quêtes qu'elles
 * portent (stewarded_guild_ids, stewarded_company_ids ; PA, 2026-12-29).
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

/**
 * Le nuage des rôles du profil : un badge par nom de rôle, avec le nombre d'entités où la personne le tient, sans les
 * rôles des guildes qu'elle tient pour Pi.
 */
export function crossRoleCloud(
  roles: { name: string; color: string | null; entity_id: string; entity_type: string }[],
  stewarded: string[],
): { name: string; color: string | null; count: number }[] {
  const skip = new Set(stewarded);
  const seen = new Map<string, { name: string; color: string | null; count: number }>();
  for (const r of roles) {
    if (String(r.entity_type).toLowerCase() === "guild" && skip.has(r.entity_id)) continue;
    const key = r.name.toLowerCase();
    const known = seen.get(key);
    if (known) known.count++;
    else seen.set(key, { name: r.name, color: r.color, count: 1 });
  }
  return [...seen.values()];
}

/** Les organisations du profil sans celles tenues pour Pi. */
export function withoutStewardedCompanies<T extends { companyId?: string }>(companies: T[], stewarded: string[]): T[] {
  if (stewarded.length === 0) return companies;
  const set = new Set(stewarded);
  return companies.filter((c) => !c.companyId || !set.has(c.companyId));
}

/** Les quêtes du profil sans celles d'une guilde ou d'une organisation tenue pour Pi. */
export function questsOutsideStewarded<T>(
  quests: T[],
  questOf: (item: T) => { guild_id?: string | null; company_id?: string | null } | null | undefined,
  stewardedGuilds: string[],
  stewardedCompanies: string[],
): T[] {
  if (stewardedGuilds.length === 0 && stewardedCompanies.length === 0) return quests;
  const guilds = new Set(stewardedGuilds);
  const companies = new Set(stewardedCompanies);
  return quests.filter((item) => {
    const q = questOf(item);
    return !(q?.guild_id && guilds.has(q.guild_id)) && !(q?.company_id && companies.has(q.company_id));
  });
}
