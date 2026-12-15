/**
 * Besoins d'un territoire (`territory_needs`, PA, 2026-12-15) : les besoins ouverts écrits par les quêtes du
 * territoire et de tout ce qu'il contient, lus avec les droits de la personne (une quête cachée ne montre jamais ses
 * besoins ; les besoins supposés par le moteur n'y figurent pas). La base décide qui figure ; ces fonctions disent
 * seulement comment l'afficher et où mène chaque besoin.
 */

export const TERRITORY_NEEDS_TAB = "needs";
export const TERRITORY_NEEDS_PAGE = 20;
export const TERRITORY_NEEDS_PREVIEW = 3;

export interface TerritoryNeed {
  id: string;
  title: string;
  description: string | null;
  category: string;
  created_at: string;
  quest_id: string;
  quest_title: string;
  mission_budget_min: number | null;
  mission_budget_max: number | null;
  guild_id: string | null;
  guild_name: string | null;
  guild_logo_url: string | null;
  territory_id: string | null;
  territory_name: string | null;
  territory_name_i18n: unknown;
}

export interface TerritoryNeedArea { id: string; name: string; name_i18n: unknown; count: number }
export interface TerritoryNeedCategory { category: string; count: number }

export interface TerritoryNeeds {
  total: number;
  needs: TerritoryNeed[];
  categories: TerritoryNeedCategory[];
  areas: TerritoryNeedArea[];
}

export interface TerritoryNeedsFilters { category?: string | null; within?: string | null }

const list = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const num = (v: unknown): number | null => (v === null || v === undefined || v === "" || Number.isNaN(Number(v)) ? null : Number(v));

/** Réponse de `territory_needs`, tolérante à une base où la migration n'est pas encore appliquée. */
export function normalizeTerritoryNeeds(data: unknown): TerritoryNeeds {
  const d = (data ?? {}) as Record<string, unknown>;
  const needs = list<TerritoryNeed>(d.needs).map((n) => ({
    ...n,
    category: String(n.category || "GENERAL").toUpperCase(),
    mission_budget_min: num(n.mission_budget_min),
    mission_budget_max: num(n.mission_budget_max),
    guild_id: n.guild_id ?? null,
    guild_name: n.guild_name ?? null,
    guild_logo_url: n.guild_logo_url ?? null,
    territory_id: n.territory_id ?? null,
    territory_name: n.territory_name ?? null,
    territory_name_i18n: n.territory_name_i18n ?? null,
  }));
  return {
    total: Number(d.total ?? needs.length) || 0,
    needs,
    categories: list<TerritoryNeedCategory>(d.categories).map((c) => ({ category: String(c.category).toUpperCase(), count: Number(c.count) || 0 })),
    areas: list<TerritoryNeedArea>(d.areas).map((a) => ({ ...a, name_i18n: a.name_i18n ?? null, count: Number(a.count) || 0 })),
  };
}

/** Ancre d'un besoin sur la page de sa quête (posée par la liste des besoins de la quête). */
export const needAnchor = (needId: string) => `need-${needId}`;

/** Où mène un besoin : la page de sa quête, à l'endroit du besoin, là où l'on propose son aide. */
export function territoryNeedLink(need: Pick<TerritoryNeed, "id" | "quest_id">): string {
  return `/quests/${need.quest_id}#${needAnchor(need.id)}`;
}

/**
 * Le même besoin pour un visiteur sans compte (PA, 2026-12-15) : l'inscription d'abord, puis retour à l'endroit du
 * besoin. `/signup?redirect=` garde le retour dans `postAuthRedirect`, comme les autres liens « se connecter ».
 */
export function needSignupLink(need: Pick<TerritoryNeed, "id" | "quest_id">): string {
  return `/signup?redirect=${encodeURIComponent(territoryNeedLink(need))}`;
}

/** « Je peux aider » : la quête pour une personne connectée, l'inscription (avec retour) pour un visiteur. */
export function needHelpLink(need: Pick<TerritoryNeed, "id" | "quest_id">, signedIn: boolean): string {
  return signedIn ? territoryNeedLink(need) : needSignupLink(need);
}

/** Arguments de l'appel, filtres vides omis (une catégorie « toutes » n'est pas un filtre). */
export function territoryNeedsArgs(territoryId: string, filters: TerritoryNeedsFilters = {}, limit = TERRITORY_NEEDS_PAGE, offset = 0) {
  const args: Record<string, unknown> = { p_territory_id: territoryId, p_limit: limit, p_offset: offset };
  if (filters.category && filters.category !== "all") args.p_category = filters.category;
  if (filters.within && filters.within !== "all") args.p_within = filters.within;
  return args;
}

/**
 * Budget de mission de la quête, tel que sa page l'affiche déjà (« ≈ €min – €max ») ; rien si la quête n'en a pas.
 * Un seul bout connu suffit (« 500 € », « jusqu'à 800 € »).
 */
export function missionBudgetLabel(min: number | null, max: number | null, locale = "fr"): { kind: "range" | "single"; text: string } | null {
  const fmt = (v: number) => `${Math.round(v).toLocaleString(locale)} €`;
  const lo = min && min > 0 ? min : null;
  const hi = max && max > 0 ? max : null;
  if (lo && hi && lo !== hi) return { kind: "range", text: `${fmt(Math.min(lo, hi))} – ${fmt(Math.max(lo, hi))}` };
  const one = hi ?? lo;
  return one ? { kind: "single", text: fmt(one) } : null;
}
