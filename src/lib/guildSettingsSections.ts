/**
 * Rangement des réglages d'une guilde (docs/reglages-guilde.md) : « Régler » la guilde, puis « Gérer » ses membres et ses liens.
 * Les pages gardent leur clé d'adresse (`?tab=…`) : des notifications et des liens déjà envoyés s'en servent.
 */
export const GUILD_SETTINGS_SECTIONS = [
  { key: "profile", group: "settings", tabs: ["identity", "documents"] },
  { key: "membership", group: "settings", tabs: ["membership", "membership-contributions"] },
  { key: "access", group: "settings", tabs: ["roles", "access", "quest-classes"] },
  { key: "tools", group: "settings", tabs: ["features", "services", "availability"] },
  { key: "integrations", group: "settings", tabs: ["website", "mcp", "agent"] },
  { key: "economy", group: "settings", tabs: ["billing", "accounting", "governance", "defaults"] },
  { key: "people", group: "manage", tabs: ["members", "adherents", "applications"] },
  { key: "links", group: "manage", tabs: ["partnerships", "seats"] },
  { key: "quests", group: "manage", tabs: ["quest-proposals"] },
] as const;

export const GUILD_SETTINGS_GROUPS = ["settings", "manage"] as const;

export type GuildSettingsSection = (typeof GUILD_SETTINGS_SECTIONS)[number];
export type GuildSettingsTab = GuildSettingsSection["tabs"][number];

/** Pages réunies avec une autre : l'ancienne adresse mène à la nouvelle page. */
const MERGED_TABS: Record<string, GuildSettingsTab> = { "services-display": "services" };

/** Page à afficher pour une adresse `?tab=…`, y compris celle d'une page réunie à une autre. */
export const resolveGuildSettingsTab = (tab: string | null): string => (tab ? MERGED_TABS[tab] ?? tab : "identity");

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

/** Cotisation de la guilde : une seule à la fois. Les euros l'emportent sur les Coins, comme sur la page de la guilde. */
export type GuildDuesMode = "none" | "euros" | "coins";

export const guildDuesMode = (guild: { euro_membership_enabled?: boolean | null; enable_membership?: boolean | null }): GuildDuesMode =>
  guild.euro_membership_enabled ? "euros" : guild.enable_membership ? "coins" : "none";

/**
 * Ce qu'enregistre le choix de cotisation. Passer aux euros ne touche pas `enable_membership` : la page de la guilde
 * affiche la carte en euros dès que `euro_membership_enabled` est vrai, et le vote réservé aux adhérents lit alors
 * les formules (guildVotingAccess).
 */
export function duesModeUpdate(mode: GuildDuesMode): { euro_membership_enabled: boolean; enable_membership?: boolean } {
  if (mode === "euros") return { euro_membership_enabled: true };
  return { euro_membership_enabled: false, enable_membership: mode === "coins" };
}

/** Clés de `features_config` réglées par la page Outils ; les autres (« Qui peut… ») ont leur propre page. */
export const TOOL_FEATURE_KEYS = ["discussionTab", "docsSpace", "events", "showMemberServices", "rituals"] as const;

/** Ajoute des réglages à `features_config` sans effacer ceux qu'une autre page a enregistrés entre-temps. */
export function mergeFeatures(current: unknown, patch: Record<string, unknown>): Record<string, unknown> {
  const base = current && typeof current === "object" && !Array.isArray(current) ? (current as Record<string, unknown>) : {};
  return { ...base, ...patch };
}
