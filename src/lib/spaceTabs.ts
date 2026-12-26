/**
 * « Mon espace » en six onglets (décision de PA du 26/12, audit design) : les 13 anciens onglets deviennent des
 * sous-onglets, et chaque `?tab=` garde son adresse (les notifications et SPACE_TABS_FROM_SETTINGS y mènent).
 */
export const SPACE_GROUPS = [
  { key: "tasks", tabs: ["tasks"] },
  { key: "quests", tabs: ["quests", "ideas", "drafts"] },
  { key: "teams", tabs: ["teams"] },
  { key: "services", tabs: ["services", "bookings", "calendar", "courses"] },
  { key: "wallet", tabs: ["wallet", "contributions"] },
  { key: "more", tabs: ["starred", "assistant"] },
] as const;

export type SpaceGroupKey = (typeof SPACE_GROUPS)[number]["key"];

/** Le groupe qui contient un onglet (les tâches pour un onglet inconnu). */
export function spaceGroupOf(tab: string): (typeof SPACE_GROUPS)[number] {
  return SPACE_GROUPS.find((g) => (g.tabs as readonly string[]).includes(tab)) ?? SPACE_GROUPS[0];
}
