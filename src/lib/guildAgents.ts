/**
 * Les agents accessibles par les guildes de la personne (PA, 28/12), dans Mon espace › Assistant : un agent rattaché à
 * plusieurs de ses guildes n'apparaît qu'une fois, de préférence là où il est gratuit pour elle. Même règle de
 * gratuité que l'onglet des agents d'une guilde (`UnitAgentsTab`) : l'agent appartient à la guilde ou à qui l'a
 * rattaché, et `free_for` vaut members, ou admins pour un admin. Le serveur reste seul juge au moment de payer.
 */
export type GuildAgentRow = {
  agent_id: string;
  unit_id: string;
  free_for: string | null;
  admitted_by_user_id: string | null;
  agents: { id: string; name: string; avatar_url: string | null; creator_user_id: string | null; owner_type: string | null; owner_id: string | null } | null;
};
export type MyGuild = { id: string; name: string; logo: string | null; isAdmin: boolean };
export type GuildAgent = { id: string; name: string; avatar: string | null; guild: MyGuild; free: boolean; otherGuilds: number };

export function isFreeInGuild(row: GuildAgentRow, guild: MyGuild): boolean {
  const a = row.agents;
  if (!a || !row.free_for || row.free_for === "nobody") return false;
  const owned = row.admitted_by_user_id === a.creator_user_id || (a.owner_type === "guild" && a.owner_id === row.unit_id);
  if (!owned) return false;
  return row.free_for === "members" || (row.free_for === "admins" && guild.isAdmin);
}

export function guildAgents(rows: GuildAgentRow[], guilds: MyGuild[], exclude: Set<string> = new Set()): GuildAgent[] {
  const byGuild = new Map(guilds.map((g) => [g.id, g]));
  const by = new Map<string, GuildAgent>();
  for (const r of rows) {
    const guild = byGuild.get(r.unit_id);
    if (!r.agents || !guild || exclude.has(r.agent_id)) continue;
    const free = isFreeInGuild(r, guild);
    const seen = by.get(r.agent_id);
    if (!seen) { by.set(r.agent_id, { id: r.agent_id, name: r.agents.name, avatar: r.agents.avatar_url, guild, free, otherGuilds: 0 }); continue; }
    seen.otherGuilds++;
    if (free && !seen.free) { seen.guild = guild; seen.free = true; }
  }
  return [...by.values()].sort((a, b) => Number(b.free) - Number(a.free) || a.name.localeCompare(b.name));
}
