/**
 * « Légal » (lot 6 de l'audit « À propos ») : une seule porte, `/legal`, à cinq onglets. Le contact la quitte pour sa
 * propre page (`/contact`, lien du pied de page). Les anciennes adresses (/cookies, /terms, /privacy, les pages
 * orphelines Règles de la communauté, Éthique IA et Sécurité, et l'ancien onglet `?tab=contact`) restent liées depuis
 * des e-mails, le bandeau des cookies et des sites amis : chacune mène ici à l'onglet qui contient son texte, avec
 * ses autres paramètres et son ancre.
 */

export const LEGAL_TABS = ["mentions", "terms", "privacy", "cookies", "rules"] as const;
export type LegalTab = (typeof LEGAL_TABS)[number];

export const LEGAL_DEFAULT_TAB: LegalTab = "mentions";

/** Clé i18n du libellé de chaque onglet, dans l'ordre d'affichage. */
export const LEGAL_TAB_LABELS: Record<LegalTab, string> = {
  mentions: "legalHub.tabs.mentions",
  terms: "legalHub.tabs.terms",
  privacy: "legalHub.tabs.privacy",
  cookies: "legalHub.tabs.cookies",
  rules: "legalHub.tabs.rules",
};

/**
 * Les trois pages que l'onglet « Règles & IA » empile, dans l'ordre de lecture, chacune sous son ancre : une ancienne
 * adresse (/security…) mène à sa section, pas au haut de l'onglet.
 */
export const LEGAL_RULES_SECTIONS = ["community-guidelines", "ai-ethics", "security"] as const;
export type LegalRulesSection = (typeof LEGAL_RULES_SECTIONS)[number];

/** Ancre de la section Cookies de la politique de confidentialité, que d'autres textes citent. */
export const PRIVACY_COOKIES_ANCHOR = "privacy-cookies";

/**
 * Noms d'onglets de `/legal?tab=` qui ne sont plus des onglets → onglet du hub. Les anciens onglets de LegalHub étaient
 * privacy, terms (toujours là) et contact (parti, voir plus bas) ; les noms des pages empilées dans « Règles & IA »
 * mènent à leur section.
 */
export const LEGAL_TAB_ALIASES: Record<string, LegalTab> = {
  "community-guidelines": "rules",
  "ai-ethics": "rules",
  security: "rules",
};

/** Anciens noms d'onglets qui mènent à une autre page que le hub. */
const LEGAL_TAB_ELSEWHERE: Record<string, string> = {
  contact: "/contact",
};

function isLegalTab(value: string): value is LegalTab {
  return (LEGAL_TABS as readonly string[]).includes(value);
}

/** L'onglet du hub pour une valeur de `?tab=` ; un nom inconnu ou vide retombe sur `fallback` (Mentions légales). */
export function resolveLegalTab(raw: string | null | undefined, fallback: LegalTab = LEGAL_DEFAULT_TAB): LegalTab {
  const key = (raw ?? "").trim();
  if (!key) return fallback;
  if (isLegalTab(key)) return key;
  return LEGAL_TAB_ALIASES[key] ?? fallback;
}

/** Une ancienne adresse : un onglet du hub, éventuellement à une ancre précise. */
export type OldLegalAddress = { tab: LegalTab; anchor?: string };

export const LEGAL_REDIRECTS: Record<string, OldLegalAddress> = {
  "/terms": { tab: "terms" },
  "/privacy": { tab: "privacy" },
  "/cookies": { tab: "cookies" },
  "/community-guidelines": { tab: "rules", anchor: "community-guidelines" },
  "/ai-ethics": { tab: "rules", anchor: "ai-ethics" },
  "/security": { tab: "rules", anchor: "security" },
};

function normalisePath(pathname: string): string {
  const trimmed = pathname.replace(/\/+$/, "");
  return trimmed || "/";
}

function withHash(hash: string): string {
  return hash && !hash.startsWith("#") ? `#${hash}` : hash;
}

/** Ancre d'un ancien nom d'onglet qui désigne une section de « Règles & IA » (`?tab=security` → `#security`). */
function sectionOf(rawTab: string): string {
  return (LEGAL_RULES_SECTIONS as readonly string[]).includes(rawTab) ? `#${rawTab}` : "";
}

function hubUrl(tab: LegalTab, params: URLSearchParams, anchor: string): string {
  params.delete("tab");
  const rest = params.toString();
  return `/legal?tab=${tab}${rest ? `&${rest}` : ""}${anchor}`;
}

/**
 * La nouvelle adresse d'une ancienne page de l'espace « Légal », ou `null` si l'adresse est déjà la bonne (ou ne fait
 * pas partie de cet espace). Les autres paramètres suivent ; l'ancre donnée l'emporte sur celle de la section.
 * `/legal` lui-même n'est redirigé que pour un ancien nom d'onglet ou un nom inconnu.
 */
export function legalRedirectUrl(pathname: string, search = "", hash = ""): string | null {
  const path = normalisePath(pathname);
  const params = new URLSearchParams(search);
  const anchor = withHash(hash);

  if (path === "/legal") {
    const raw = (params.get("tab") ?? "").trim();
    if (!raw || isLegalTab(raw)) return null;
    const elsewhere = LEGAL_TAB_ELSEWHERE[raw];
    if (elsewhere) {
      params.delete("tab");
      const query = params.toString();
      return `${elsewhere}${query ? `?${query}` : ""}${anchor}`;
    }
    return hubUrl(resolveLegalTab(raw), params, anchor || sectionOf(raw));
  }

  const entry = LEGAL_REDIRECTS[path];
  if (!entry) return null;
  return hubUrl(entry.tab, params, anchor || (entry.anchor ? `#${entry.anchor}` : ""));
}
