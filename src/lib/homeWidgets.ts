/**
 * L'accueil connecté en tableau de bord (décision de PA, 28/12) : des widgets que chacun ajoute, retire, déplace et
 * met en pleine ou demi-largeur, gardés sur le compte (`user_home_widgets`). Sans arrangement enregistré, l'ordre
 * vient de ce que la personne porte (`homeBlocks`).
 */
import { homeBlocks, type HomeBlock, type HomeProfile } from "./homeLayout";

export const WIDGET_IDS = [
  "pending", "journeys", "quests", "nextTasks", "guildShortcuts", "opportunities", "guildsActivity", "news", "digest",
  "inspirations", "agents",
] as const;
export type WidgetId = (typeof WIDGET_IDS)[number];
export type WidgetSize = "half" | "full";
export type HomeWidget = { id: WidgetId; size: WidgetSize };

/** Largeur par défaut : les listes riches en pleine largeur, les résumés en demi-largeur. */
export const DEFAULT_SIZE: Record<WidgetId, WidgetSize> = {
  pending: "full", journeys: "half", quests: "full", nextTasks: "half", guildShortcuts: "half", opportunities: "full",
  guildsActivity: "half", news: "full", digest: "full", inspirations: "full", agents: "half",
};

const FROM_BLOCK: Record<HomeBlock, WidgetId> = {
  pending: "pending", journeys: "journeys", quests: "quests", guildShortcuts: "guildShortcuts", opportunities: "opportunities",
  guildsActivity: "guildsActivity", news: "news", digest: "digest", tasks: "nextTasks", inspirations: "inspirations",
};

export const isWidgetId = (v: unknown): v is WidgetId => WIDGET_IDS.includes(v as WidgetId);

export function defaultWidgets(p: HomeProfile | null | undefined): HomeWidget[] {
  return pairHalves(homeBlocks(p).map((b) => FROM_BLOCK[b]).map((id) => ({ id, size: DEFAULT_SIZE[id] })));
}

/** Ce que l'écran peut afficher d'un arrangement enregistré : widgets connus, une fois chacun, largeur valide. */
export function sanitizeWidgets(saved: unknown): HomeWidget[] | null {
  if (!Array.isArray(saved)) return null;
  const seen = new Set<string>();
  const out: HomeWidget[] = [];
  for (const w of saved) {
    const id = (w as any)?.id;
    if (!isWidgetId(id) || seen.has(id)) continue;
    seen.add(id);
    const size = (w as any)?.size === "half" || (w as any)?.size === "full" ? (w as any).size : DEFAULT_SIZE[id];
    out.push({ id, size });
  }
  return out;
}

export function moveWidget(list: HomeWidget[], index: number, delta: -1 | 1): HomeWidget[] {
  const to = index + delta;
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  [next[index], next[to]] = [next[to], next[index]];
  return next;
}

export const removeWidget = (list: HomeWidget[], id: WidgetId) => list.filter((w) => w.id !== id);
export const addWidget = (list: HomeWidget[], id: WidgetId) => (list.some((w) => w.id === id) ? list : [...list, { id, size: DEFAULT_SIZE[id] }]);
export const toggleWidgetSize = (list: HomeWidget[], id: WidgetId) =>
  list.map((w) => (w.id === id ? { ...w, size: w.size === "full" ? "half" : "full" } : w)) as HomeWidget[];
export const missingWidgets = (list: HomeWidget[]) => WIDGET_IDS.filter((id) => !list.some((w) => w.id === id));

/**
 * Largeur affichée (PA, 28/12 : deux widgets côte à côte) : deux demi-largeurs qui se suivent partagent une ligne ;
 * une demi-largeur sans voisine prend toute la ligne, pour ne pas laisser un grand vide à côté d'elle.
 */
export function displayedSizes(list: HomeWidget[]): WidgetSize[] {
  const out: WidgetSize[] = [];
  for (let i = 0; i < list.length; i++) {
    if (list[i].size === "half" && list[i + 1]?.size === "half") { out.push("half", "half"); i++; continue; }
    out.push("full");
  }
  return out;
}

/** Ordre par défaut : chaque demi-largeur est rapprochée de la suivante, l'ordre des pleines largeurs ne bouge pas. */
export function pairHalves(list: HomeWidget[]): HomeWidget[] {
  const halves = list.filter((w) => w.size === "half");
  const partner = new Map<HomeWidget, HomeWidget>();
  for (let i = 0; i + 1 < halves.length; i += 2) partner.set(halves[i], halves[i + 1]);
  const pulled = new Set(partner.values());
  const out: HomeWidget[] = [];
  for (const w of list) {
    if (pulled.has(w)) continue;
    out.push(w);
    const p = partner.get(w);
    if (p) out.push(p);
  }
  return out;
}
