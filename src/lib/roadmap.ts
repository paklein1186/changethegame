/**
 * Feuille de route (À propos › Feuille de route, lot 7 de l'audit « À propos ») : une seule source pour ses trois
 * parties. Les textes sont sous `roadmap.items.<key>` (titre et phrase) dans fr.json et en.json.
 *
 * « Récemment » se met à jour chaque mois : ajouter en tête ce qui a changé pour les personnes qui utilisent la
 * plateforme (lu dans les PR fusionnées), avec son mois `YYYY-MM`, du plus récent au plus ancien, et retirer ce
 * qui a plus d'un an. Pas de nom de personne, pas de détail de sécurité.
 * « En cours » : seulement ce qui est commencé et visible dans l'historique. « Ensuite » n'a jamais de date
 * (décision de l'audit).
 */

/** Un élément de la feuille de route ; `to` mène à l'endroit où le voir. */
export interface RoadmapItem {
  key: string;
  /** Mois de mise en ligne, `YYYY-MM` : seulement dans « Récemment ». */
  date?: string;
  to?: string;
}

export const ROADMAP_RECENT: readonly RoadmapItem[] = [
  { key: "methodologies", date: "2026-12", to: "/explore?tab=methodologies" },
  { key: "cooperativeVotes", date: "2026-12", to: "/about?tab=cooperative" },
  { key: "skillsServices", date: "2026-12" },
  { key: "leads", date: "2026-12" },
  { key: "assistantIntegration", date: "2026-12", to: "/integrer" },
  { key: "startWithoutAccount", date: "2026-12", to: "/initiative" },
  { key: "mySpace", date: "2026-12", to: "/work" },
  { key: "homeToHandle", date: "2026-12", to: "/home" },
  { key: "translatedNotifications", date: "2026-12" },
  { key: "territories", date: "2026-12", to: "/territories" },
  { key: "questFrame", date: "2026-12" },
  { key: "seats", date: "2026-12" },
  { key: "euroDues", date: "2026-11" },
  { key: "partnerSites", date: "2026-11" },
];

export const ROADMAP_IN_PROGRESS: readonly RoadmapItem[] = [
  { key: "feed" },
  { key: "methodologySessions" },
];

export const ROADMAP_NEXT: readonly RoadmapItem[] = [
  { key: "governance" },
  { key: "territoryDashboards" },
  { key: "publicApi" },
  { key: "mobile" },
  { key: "contentTranslation" },
];

export const ROADMAP_SECTIONS = [
  { key: "recent", items: ROADMAP_RECENT },
  { key: "inProgress", items: ROADMAP_IN_PROGRESS },
  { key: "next", items: ROADMAP_NEXT },
] as const;

export const ROADMAP_DATE_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

/** « décembre 2026 » / « December 2026 » pour un mois `YYYY-MM`. */
export function roadmapMonthLabel(date: string, language: string): string {
  const [year, month] = date.split("-").map(Number);
  return new Intl.DateTimeFormat(language, { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(year, month - 1, 1)),
  );
}
