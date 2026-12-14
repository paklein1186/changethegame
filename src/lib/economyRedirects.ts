/**
 * « Économie » (`/ecosystem`, lot 7 de l'audit « À propos ») : trois onglets au lieu de six. Revenus, Crédits et
 * Réseau de valeur ouvert sont réunis dans « Monnaies & valeur » ; la Gouvernance rejoint À propos › Coopérative.
 * Les anciens onglets et les anciennes adresses (`/revenue-models`, `/credit-economy`) restent liés depuis des
 * notifications, des documents et des sites amis : chacun mène au nouvel onglet, à la section qui le remplace,
 * avec ses autres paramètres.
 */
import { ECONOMY_PATH } from "@/lib/aboutContent";

export const ECONOMY_TABS = ["currencies", "funding", "trust"] as const;
export type EconomyTab = (typeof ECONOMY_TABS)[number];

export const ECONOMY_DEFAULT_TAB: EconomyTab = "currencies";

/** Clé i18n du libellé de chaque onglet, dans l'ordre d'affichage. */
export const ECONOMY_TAB_LABELS: Record<EconomyTab, string> = {
  currencies: "economyHub.tabs.currencies",
  funding: "economyHub.tabs.funding",
  trust: "economyHub.tabs.trust",
};

/**
 * Ancres des sections de « Monnaies & valeur » : chacune porte l'`id` de l'ancien onglet qu'elle remplace
 * (`credits` est la section Crédits de la page Revenus, qui ouvre l'explication des crédits).
 */
export const CURRENCIES_SECTIONS = { revenue: "revenue", credits: "credits", ovn: "ovn" } as const;

/** Un ancien onglet : un onglet d'Économie (et sa section), ou une autre page. */
export type OldEconomyTab = { tab: EconomyTab; anchor?: string } | { to: string };

export const ECONOMY_TAB_ALIASES: Record<string, OldEconomyTab> = {
  revenue: { tab: "currencies", anchor: CURRENCIES_SECTIONS.revenue },
  credits: { tab: "currencies", anchor: CURRENCIES_SECTIONS.credits },
  ovn: { tab: "currencies", anchor: CURRENCIES_SECTIONS.ovn },
  // La gouvernance de la coopérative (assemblée générale, collèges) a un seul texte, dans À propos.
  governance: { to: "/about?tab=cooperative" },
};

/** Anciennes adresses → ancien onglet qu'elles ouvraient (traduit ensuite par `ECONOMY_TAB_ALIASES`). */
export const ECONOMY_REDIRECTS: Record<string, string> = {
  "/revenue-models": "revenue",
  "/credit-economy": "credits",
};

function isEconomyTab(value: string): value is EconomyTab {
  return (ECONOMY_TABS as readonly string[]).includes(value);
}

function normalisePath(pathname: string): string {
  const trimmed = pathname.replace(/\/+$/, "");
  return trimmed || "/";
}

function withQuery(base: string, params: URLSearchParams, anchor: string): string {
  const rest = params.toString();
  const sep = base.includes("?") ? "&" : "?";
  return `${base}${rest ? `${sep}${rest}` : ""}${anchor}`;
}

/**
 * La nouvelle adresse pour un ancien onglet d'Économie ou une ancienne page, ou `null` quand l'adresse est déjà
 * la bonne (onglet actuel ou pas d'onglet) ou n'est pas de l'espace Économie. Un nom d'onglet inconnu mène à
 * l'onglet par défaut. Les autres paramètres suivent ; l'ancre donnée l'emporte sur celle de l'ancien onglet.
 */
export function economyRedirectUrl(pathname: string, search = "", hash = ""): string | null {
  const path = normalisePath(pathname);
  const params = new URLSearchParams(search);
  let raw: string;
  if (path === ECONOMY_PATH) {
    const current = params.get("tab");
    if (current === null || isEconomyTab(current)) return null;
    raw = current.trim();
  } else if (path in ECONOMY_REDIRECTS) {
    raw = ECONOMY_REDIRECTS[path];
  } else {
    return null;
  }
  params.delete("tab");
  const given = hash && !hash.startsWith("#") ? `#${hash}` : hash;
  if (isEconomyTab(raw)) return withQuery(`${ECONOMY_PATH}?tab=${raw}`, params, given);
  const entry = ECONOMY_TAB_ALIASES[raw];
  if (!entry) return withQuery(`${ECONOMY_PATH}?tab=${ECONOMY_DEFAULT_TAB}`, params, given);
  if ("to" in entry) return withQuery(entry.to, params, given);
  const anchor = given || (entry.anchor ? `#${entry.anchor}` : "");
  return withQuery(`${ECONOMY_PATH}?tab=${entry.tab}`, params, anchor);
}

/** L'onglet affiché pour une valeur de `?tab=` (après redirection, un nom inconnu retombe sur le défaut). */
export function resolveEconomyTab(raw: string | null | undefined): EconomyTab {
  const key = (raw ?? "").trim();
  return isEconomyTab(key) ? key : ECONOMY_DEFAULT_TAB;
}
