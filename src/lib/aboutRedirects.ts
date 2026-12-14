/**
 * « À propos » (lot 3 de l'audit, décision 5 de PA du 2026-12-15) : une seule porte, `/about`, à six onglets.
 * Les pages qu'elle remplace (Vision, Équipe, Raison d'être, Cas d'usage, Feuille de route…) restent liées depuis
 * des notifications, des documents, les conditions d'utilisation (`/vision?tab=manifesto`) et des sites amis :
 * chaque ancienne adresse mène ici à l'onglet qui contient désormais son contenu, avec ses autres paramètres.
 */

export const ABOUT_TABS = ["brief", "how-it-works", "cooperative", "team", "manifesto", "roadmap"] as const;
export type AboutTab = (typeof ABOUT_TABS)[number];

export const ABOUT_DEFAULT_TAB: AboutTab = "brief";

/** Clé i18n du libellé de chaque onglet, dans l'ordre d'affichage. */
export const ABOUT_TAB_LABELS: Record<AboutTab, string> = {
  brief: "aboutHub.tabs.brief",
  "how-it-works": "aboutHub.tabs.howItWorks",
  cooperative: "aboutHub.tabs.cooperative",
  team: "aboutHub.tabs.team",
  manifesto: "aboutHub.tabs.manifesto",
  roadmap: "aboutHub.tabs.roadmap",
};

/**
 * Anciens noms d'onglets (de /vision, /team, et ceux qu'on a pu écrire dans `/about?tab=`) → onglet du hub.
 * Les noms de /vision et de /team ne se contredisent pas (« cooperative » est la coopérative dans les deux).
 */
export const ABOUT_TAB_ALIASES: Record<string, AboutTab> = {
  // /vision
  purpose: "brief",
  "use-cases": "brief",
  features: "brief",
  platform: "brief",
  vision: "brief",
  about: "brief",
  "what-comes-next": "roadmap",
  // /team
  networks: "team",
  // Gouvernance de la coopérative (assemblée générale) : rejoint Coopérative.
  governance: "cooperative",
  shares: "cooperative",
};

function isAboutTab(value: string): value is AboutTab {
  return (ABOUT_TABS as readonly string[]).includes(value);
}

/** L'onglet du hub pour une valeur de `?tab=` ; un nom inconnu ou vide retombe sur `fallback` (En bref). */
export function resolveAboutTab(raw: string | null | undefined, fallback: AboutTab = ABOUT_DEFAULT_TAB): AboutTab {
  const key = (raw ?? "").trim();
  if (!key) return fallback;
  if (isAboutTab(key)) return key;
  return ABOUT_TAB_ALIASES[key] ?? fallback;
}

/**
 * Une ancienne adresse : soit un onglet du hub (`tab`, et `tabbed` quand l'ancienne page avait ses propres onglets,
 * dont la valeur de `?tab=` est alors traduite), soit une autre page (`to`).
 */
export type OldAboutAddress = { tab: AboutTab; tabbed?: boolean } | { to: string };

export const ABOUT_REDIRECTS: Record<string, OldAboutAddress> = {
  "/vision": { tab: "brief", tabbed: true },
  "/team": { tab: "team", tabbed: true },
  "/purpose": { tab: "brief" },
  "/platform": { tab: "brief" },
  "/features": { tab: "brief" },
  "/use-cases": { tab: "brief" },
  "/how-it-works": { tab: "how-it-works" },
  "/cooperative": { tab: "cooperative" },
  // Ancienne route citée par l'assistant d'intention (interpret-intent).
  "/cooperative-venture": { tab: "cooperative" },
  "/governance": { tab: "cooperative" },
  "/manifesto": { tab: "manifesto" },
  "/roadmap": { tab: "roadmap" },
  "/what-comes-next": { tab: "roadmap" },
  // Le support est devenu les guides ; /bugs reste une page (elle ouvre la bulle de signalement).
  "/support": { to: "/guides" },
};

function normalisePath(pathname: string): string {
  const trimmed = pathname.replace(/\/+$/, "");
  return trimmed || "/";
}

/**
 * La nouvelle adresse d'une ancienne page de l'espace « À propos », ou `null` si ce chemin n'en fait pas partie.
 * Les autres paramètres et l'ancre suivent ; `tab` est remplacé par l'onglet du hub.
 */
export function aboutRedirectUrl(pathname: string, search = "", hash = ""): string | null {
  const entry = ABOUT_REDIRECTS[normalisePath(pathname)];
  if (!entry) return null;
  const params = new URLSearchParams(search);
  const anchor = hash && !hash.startsWith("#") ? `#${hash}` : hash;
  if ("to" in entry) {
    const query = params.toString();
    return `${entry.to}${query ? `?${query}` : ""}${anchor}`;
  }
  const tab = entry.tabbed ? resolveAboutTab(params.get("tab"), entry.tab) : entry.tab;
  params.delete("tab");
  const rest = params.toString();
  return `/about?tab=${tab}${rest ? `&${rest}` : ""}${anchor}`;
}
