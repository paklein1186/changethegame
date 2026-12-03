/**
 * Rangement des réglages d'une guilde en six rubriques (docs/reglages-guilde.md).
 * Les pages gardent leur clé d'adresse (`?tab=…`) : des notifications et des liens déjà envoyés s'en servent.
 */
export const GUILD_SETTINGS_SECTIONS = [
  { key: "identity", tabs: ["identity", "features", "services", "services-display", "availability", "documents"] },
  { key: "membership", tabs: ["membership", "membership-contributions", "adherents", "applications"] },
  { key: "access", tabs: ["members", "roles", "access", "governance", "defaults"] },
  { key: "links", tabs: ["partnerships", "seats"] },
  { key: "integrations", tabs: ["website", "mcp", "agent"] },
  { key: "economy", tabs: ["billing", "accounting"] },
] as const;

export type GuildSettingsSection = (typeof GUILD_SETTINGS_SECTIONS)[number];
export type GuildSettingsTab = GuildSettingsSection["tabs"][number];

/** Une guilde qui cotise en euros n'a pas besoin, par défaut, des réglages Coins, crédits, XP et $CTG. */
export const hidesInternalEconomy = (guild: { euro_membership_enabled?: boolean | null }): boolean => !!guild.euro_membership_enabled;

/** Rubriques du menu. L'économie interne reste atteignable : sur demande, ou si l'adresse y mène. */
export function guildSettingsSections(
  guild: { euro_membership_enabled?: boolean | null },
  { showEconomy, activeTab }: { showEconomy: boolean; activeTab: string },
): GuildSettingsSection[] {
  return GUILD_SETTINGS_SECTIONS.filter((section) =>
    section.key !== "economy" || showEconomy || !hidesInternalEconomy(guild)
    || (section.tabs as readonly string[]).includes(activeTab));
}
