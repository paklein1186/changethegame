/**
 * Onglets communs des pages d'entités (décision de PA du 26/12) : À propos · Travail · Réseau · Activité · Plus.
 * Une page range ses anciens onglets dans ces groupes ; chaque ancien `?tab=` garde son adresse et devient un sous-onglet.
 */
export type EntityTabGroupKey = "about" | "work" | "network" | "activity" | "more";

export interface EntityTabGroup<T extends string = string> {
  key: EntityTabGroupKey;
  tabs: readonly T[];
}

/** L'organisation : 9 onglets ramenés à 5. */
export const COMPANY_TAB_GROUPS = [
  { key: "about", tabs: ["overview"] },
  { key: "work", tabs: ["quests", "services", "jobs"] },
  { key: "network", tabs: ["members", "partnerships", "trust"] },
  { key: "activity", tabs: ["wall"] },
  { key: "more", tabs: ["ai-chat"] },
] as const satisfies readonly EntityTabGroup[];

/** Le territoire : 8 onglets ramenés à 4 (pas d'activité propre ; le vivant est rangé avec l'écosystème). */
export const TERRITORY_TAB_GROUPS = [
  { key: "about", tabs: ["portal"] },
  { key: "work", tabs: ["quests", "needs"] },
  { key: "network", tabs: ["ecosystem", "living", "graph"] },
  { key: "more", tabs: ["intelligence", "admin"] },
] as const satisfies readonly EntityTabGroup[];

/** Le groupe qui contient un onglet (le premier groupe pour un onglet inconnu). */
export function entityTabGroupOf<G extends EntityTabGroup>(groups: readonly G[], tab: string): G {
  return groups.find((g) => (g.tabs as readonly string[]).includes(tab)) ?? groups[0];
}
