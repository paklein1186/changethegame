/**
 * « Mon espace » en sept onglets (décision de PA du 26/12, audit design) : les 13 anciens onglets deviennent des
 * sous-onglets, et chaque `?tab=` garde son adresse (les notifications et SPACE_TABS_FROM_SETTINGS y mènent).
 * L'assistant a son propre onglet, en 2e position, avec ce qui l'attend (audit UX du 28/12, décision de PA) : il
 * était rangé sous « Plus », derrière les favoris.
 */
export const SPACE_GROUPS = [
  { key: "tasks", tabs: ["tasks"] },
  { key: "assistant", tabs: ["assistant"] },
  { key: "quests", tabs: ["quests", "ideas", "drafts"] },
  { key: "teams", tabs: ["teams"] },
  { key: "services", tabs: ["services", "bookings", "calendar", "courses"] },
  { key: "wallet", tabs: ["wallet", "contributions"] },
  { key: "starred", tabs: ["starred"] },
] as const;

export type SpaceGroupKey = (typeof SPACE_GROUPS)[number]["key"];

/** Le groupe qui contient un onglet (les tâches pour un onglet inconnu). */
export function spaceGroupOf(tab: string): (typeof SPACE_GROUPS)[number] {
  return SPACE_GROUPS.find((g) => (g.tabs as readonly string[]).includes(tab)) ?? SPACE_GROUPS[0];
}

/** Ce qui attend la personne dans l'onglet Assistant : propositions de son assistant et besoins supposés. */
export function assistantPendingCount(actions: readonly { kind: string; total: number }[] | undefined): number {
  return (actions ?? [])
    .filter((a) => a.kind === "assistant_proposal" || a.kind === "need_suggestion")
    .reduce((sum, a) => sum + a.total, 0);
}
