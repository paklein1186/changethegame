// Mesures du jeu découverte « La péninsule des territoires » (migration 20270119430000).
// L'écran d'administration lit seulement territorygame_funnel(p_days) : une ligne par événement mesuré, avec le
// nombre de sessions distinctes qui l'ont franchi. Aucun nom, aucun cookie, aucune adresse n'arrive ici.

export type TerritoryGameFunnelRow = { event: string; detail: string | null; sessions: number };

/** Périodes proposées à l'écran, en jours. */
export const TERRITORY_GAME_PERIODS = [7, 30, 90] as const;

/** Événements mesurés par le jeu, dans l'ordre du parcours. */
export const TERRITORY_GAME_EVENTS = [
  "visit", "start", "quick_start", "step", "irl_open", "real_click",
  "project_done", "end", "share", "lb_submit", "platform_arrival", "platform_member",
] as const;

/** Clé de traduction du nom d'un événement mesuré par le jeu. */
export const territoryGameEventLabelKey = (event: string) => `uiAdminTerritoryGame.event.${event}`;

/** Nom de l'événement : la traduction quand le jeu en mesure un connu, son nom brut sinon. */
export function territoryGameEventLabel(event: string, translate: (key: string) => string): string {
  if (!(TERRITORY_GAME_EVENTS as readonly string[]).includes(event)) return event;
  const key = territoryGameEventLabelKey(event);
  const label = translate(key);
  return label === key ? event : label;
}

/** Sessions distinctes qui ont franchi un événement (le classement le découpe parfois par précision). */
export function sessionsForEvent(rows: readonly TerritoryGameFunnelRow[], event: string): number {
  return rows.filter((row) => row.event === event).reduce((total, row) => total + (row.sessions ?? 0), 0);
}

/** Ce que l'écran met en avant : visites, parties lancées, parties menées au bout, comptes venus du jeu. */
export function summarizeTerritoryGameFunnel(rows: readonly TerritoryGameFunnelRow[]) {
  return {
    visits: sessionsForEvent(rows, "visit"),
    started: sessionsForEvent(rows, "start") + sessionsForEvent(rows, "quick_start"),
    finished: sessionsForEvent(rows, "end"),
    members: sessionsForEvent(rows, "platform_member"),
  };
}

/** Part des visites qui ont fait l'étape, en pourcentage arrondi ; 0 sans visite. */
export function shareOfVisits(step: number, visits: number): number {
  if (visits <= 0) return 0;
  return Math.round((step / visits) * 100);
}
