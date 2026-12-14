/**
 * Lecture d'un site public, partagée par scrape-entity (formulaires de création, méthodologies) et
 * enrich-actor-company (fiches d'acteurs sans gestionnaire, 2026-12-14). Sans dépendance Deno : testé par
 * src/lib/__tests__/siteReading.test.ts.
 *
 * Protection SSRF : une adresse interne (boucle locale, réseaux privés, métadonnées du nuage) n'est jamais lue, et
 * chaque redirection est vérifiée de la même façon avant d'être suivie (une redirection vers une adresse interne
 * passait auparavant avec `redirect: "follow"`).
 */

export const BLOCKED_HOSTS = [
  "localhost", "127.0.0.1", "0.0.0.0", "::1",
  "169.254.169.254", "metadata.google.internal",
];

export const BLOCKED_IP_RANGES = [
  /^10\./, /^172\.(1[6-9]|2[0-9]|3[01])\./,
  /^192\.168\./, /^0\./, /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./,
  /^fd[0-9a-f]{2}:/i, /^fe80:/i,
  // Ajoutées le 2026-12-14 : toute la boucle locale et le lien local IPv4, pas seulement 127.0.0.1 et 169.254.169.254.
  /^127\./, /^169\.254\./,
];

/** Un hôte interne ou privé. Les crochets d'une adresse IPv6 (« [::1] » dans une URL) sont retirés avant la comparaison. */
export function isBlockedHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (BLOCKED_HOSTS.includes(h)) return true;
  return BLOCKED_IP_RANGES.some((p) => p.test(h));
}

/** Une adresse qu'on peut lire : http(s), hôte public. */
export function isReadableUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return (u.protocol === "http:" || u.protocol === "https:") && !isBlockedHost(u.hostname);
  } catch {
    return false;
  }
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘",
  rdquo: "”", ldquo: "“", laquo: "«", raquo: "»", eacute: "é", egrave: "è", ecirc: "ê", agrave: "à", acirc: "â", ccedil: "ç",
  ocirc: "ô", ucirc: "û", icirc: "î", euro: "€", copy: "©",
};
/** Décode les entités HTML d'un texte pris dans une balise meta ou un titre (&#8211;, &amp;, &eacute;…). */
export function decodeEntities(text: string | null): string | null {
  if (!text) return text;
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => { try { return String.fromCodePoint(parseInt(h, 16)); } catch { return ""; } })
    .replace(/&#(\d+);/g, (_, d) => { try { return String.fromCodePoint(parseInt(d, 10)); } catch { return ""; } })
    .replace(/&([a-z]+);/gi, (m, n) => NAMED_ENTITIES[n.toLowerCase()] ?? m);
}

/**
 * Textes de porte, de bandeau ou de gabarit qui ne décrivent pas la structure (« Connect for action », « Log in »,
 * « Just another WordPress site », un bandeau de cookies…).
 */
const BOILERPLATE = /^(connect(ez-vous)?( for| pour)? ?(action|agir)?|log ?in|sign ?(in|up)|login|accept (all )?cookies?|we use cookies|enable javascript|javascript (is )?(required|disabled)|just a moment|access denied|coming soon|under construction|welcome|bienvenue|accueil|home( ?page)?|just another wordpress site|un (autre )?site (utilisant )?wordpress|site en (construction|maintenance)|page (not found|introuvable)|404\b.*)\W*$/i;
/** Un bandeau de cookies ou d'avertissement technique, reconnu à ses premiers mots. */
const NOTICE_START = /^(ce site|this (web)?site|nous utilisons|we use|en poursuivant|by continuing|en continuant|utilisation des cookies|cookies?\b|javascript\b|votre navigateur|your browser)/i;

export function usableDescription(text: string | null): string | null {
  const t = (text ?? "").replace(/\s+/g, " ").trim();
  if (t.length < 25 || BOILERPLATE.test(t)) return null;
  if (NOTICE_START.test(t) && /\b(cookies?|javascript|navigat(eur|or)|browser)\b/i.test(t)) return null;
  return t;
}

export function getMetaContent(html: string, property: string): string | null {
  for (const attr of [
    `property="${property}"`, `name="${property}"`,
    `property="twitter:${property.replace("og:", "")}"`,
    `name="twitter:${property.replace("og:", "")}"`,
  ]) {
    const escaped = attr.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const r1 = new RegExp(`<meta[^>]+${escaped}[^>]+content="([^"]*)"`, "i");
    const m1 = html.match(r1);
    if (m1?.[1]) return m1[1];
    const r2 = new RegExp(`<meta[^>]+content="([^"]*)"[^>]+${escaped}`, "i");
    const m2 = html.match(r2);
    if (m2?.[1]) return m2[1];
  }
  return null;
}

/** L'icône déclarée par la page, sinon /favicon.ico (supposée, jamais vérifiée : pour scrape-entity seulement). */
export function extractFavicon(html: string, baseUrl: string): string | null {
  const iconMatch = html.match(/<link[^>]+rel=["'](?:shortcut\s+)?icon["'][^>]+href=["']([^"']+)["']/i)
    || html.match(/<link[^>]+href=["']([^"']+)["'][^>]+rel=["'](?:shortcut\s+)?icon["']/i);
  if (iconMatch?.[1]) {
    try { return new URL(iconMatch[1], baseUrl).href; } catch { /* ignore */ }
  }
  const appleMatch = html.match(/<link[^>]+rel=["']apple-touch-icon["'][^>]+href=["']([^"']+)["']/i)
    || html.match(/<link[^>]+href=["']([^"']+)["'][^>]+rel=["']apple-touch-icon["']/i);
  if (appleMatch?.[1]) {
    try { return new URL(appleMatch[1], baseUrl).href; } catch { /* ignore */ }
  }
  try { return new URL("/favicon.ico", baseUrl).href; } catch { return null; }
}

/** Une image générée (avatar, gabarit) n'est pas une image de la structure (AGENTS.md : champs de contenu). */
export const GENERATED_IMAGE = /(dicebear|ui-avatars\.com|robohash|placehold|via\.placeholder)/i;

/**
 * Images d'un site à proposer pour une fiche (PA, 2026-12-14) : og:image, logos, icône haute définition, puis les
 * premières images du contenu. La personne choisit ; rien n'est écrit sans elle, et jamais d'image générée.
 */
export function extractImages(html: string, baseUrl: string, max = 8): string[] {
  const found: string[] = [];
  const add = (raw: string | null | undefined) => {
    if (!raw || raw.startsWith("data:")) return;
    let abs: string;
    try { abs = new URL(decodeEntities(raw) ?? raw, baseUrl).href; } catch { return; }
    if (!/^https?:/i.test(abs)) return;
    if (/(pixel|tracking|spacer|blank|1x1|gravatar|emoji|sprite)/i.test(abs)) return;
    if (/\.(ico|gif)(\?|$)/i.test(abs)) return;
    if (!found.includes(abs)) found.push(abs);
  };
  add(getMetaContent(html, "og:image"));
  add(getMetaContent(html, "og:image:secure_url"));
  const apple = html.match(/<link[^>]+rel=["']apple-touch-icon[^"']*["'][^>]+href=["']([^"']+)["']/i)
    || html.match(/<link[^>]+href=["']([^"']+)["'][^>]+rel=["']apple-touch-icon[^"']*["']/i);
  const imgs = [...html.matchAll(/<img\b[^>]*>/gi)].map((m) => m[0]);
  const src = (tag: string) => (tag.match(/\s(?:data-src|src)=["']([^"']+)["']/i) ?? [])[1];
  // Les logos d'abord (classe, alt ou nom de fichier), puis l'icône, puis les autres images.
  for (const tag of imgs) if (/logo/i.test(tag)) add(src(tag));
  add(apple?.[1]);
  for (const tag of imgs) {
    if (found.length >= max) break;
    const w = Number((tag.match(/\swidth=["']?(\d+)/i) ?? [])[1] ?? 0);
    if (w && w < 120) continue;
    add(src(tag));
  }
  return found.slice(0, max);
}

/** Retire balises, scripts et styles ; rend un texte brut. */
export function htmlToText(html: string, maxChars = 12_000): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxChars);
}

/** Le texte d'un fragment HTML, entités décodées. */
const fragmentText = (fragment: string): string =>
  (decodeEntities(fragment.replace(/<[^>]+>/g, " ")) ?? "").replace(/\s+/g, " ").trim();

/**
 * Le premier paragraphe qui présente vraiment la structure : hors en-tête, menu et pied de page, au moins 60 signes,
 * ni bandeau de cookies ni texte de gabarit.
 */
export function firstParagraph(html: string): string | null {
  const body = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<(header|nav|footer)\b[\s\S]*?<\/\1>/gi, " ");
  for (const m of body.matchAll(/<p\b[^>]*>([\s\S]{60,1200}?)<\/p>/gi)) {
    const text = usableDescription(fragmentText(m[1]));
    if (text && text.length > 40 && !/cookie/i.test(text)) return text;
  }
  return null;
}

/** Titres h1 et h2 de la page, pour reconnaître ses thèmes. */
export function headings(html: string, max = 12): string[] {
  return [...html.matchAll(/<h[12]\b[^>]*>([\s\S]*?)<\/h[12]>/gi)]
    .map((m) => fragmentText(m[1]))
    .filter((t) => t.length >= 3)
    .slice(0, max);
}

/**
 * Liens internes classés selon ce qu'ils disent de la structure (« à propos », « mission »…). Au plus `limit`
 * adresses du même site, sans doublon.
 */
const HIGH_VALUE_SLUGS = [
  "about", "mission", "vision", "values", "team", "who-we-are", "our-story",
  "what-we-do", "approach", "impact", "program", "project", "work",
  "manifesto", "philosophy", "strategy", "sector", "focus",
  // Sites en français
  "a-propos", "qui-sommes-nous", "presentation", "projet", "association", "nos-actions", "activites",
];

export function extractInternalLinks(html: string, baseUrl: string, limit = 4): string[] {
  const origin = new URL(baseUrl).origin;
  const seen = new Set<string>();
  const priority: string[] = [];
  const fallback: string[] = [];

  const linkRe = /<a[^>]+href=["']([^"'#?][^"']*?)["']/gi;
  let m: RegExpExecArray | null;
  while ((m = linkRe.exec(html)) !== null) {
    const href = m[1].trim();
    try {
      const abs = new URL(href, baseUrl).href;
      if (!abs.startsWith(origin)) continue;
      if (/\.(pdf|jpg|jpeg|png|gif|svg|css|js|ico|xml|zip)(\?|$)/i.test(abs)) continue;
      const path = new URL(abs).pathname.toLowerCase();
      if (path === "/" || path === "") continue;
      if (seen.has(abs)) continue;
      seen.add(abs);
      if (HIGH_VALUE_SLUGS.some((slug) => path.includes(slug))) priority.push(abs);
      else fallback.push(abs);
    } catch { /* ignore */ }
  }

  const result: string[] = [];
  for (const u of priority) {
    if (result.length >= limit) break;
    result.push(u);
  }
  for (const u of fallback) {
    if (result.length >= limit) break;
    result.push(u);
  }
  return result;
}

export const BOT_HEADERS = { "User-Agent": "ChangeTheGame-Bot/1.0" };

/**
 * fetch qui vérifie chaque saut : l'adresse de départ et chaque redirection doivent être http(s) vers un hôte
 * public. Rend la réponse finale et son adresse, ou null.
 */
export async function safeFetch(
  url: string,
  init: { signal?: AbortSignal; headers?: Record<string, string>; method?: string } = {},
  maxHops = 5,
): Promise<{ res: Response; url: string } | null> {
  let current = url;
  for (let hop = 0; hop <= maxHops; hop++) {
    if (!isReadableUrl(current)) return null;
    const res = await fetch(current, { ...init, redirect: "manual" });
    const location = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && location) {
      await res.body?.cancel();
      try { current = new URL(location, current).href; } catch { return null; }
      continue;
    }
    return { res, url: current };
  }
  return null;
}

/** Lit une page avec un délai court ; rend son HTML (1 Mo au plus) et son adresse après redirections, ou null. */
export async function fetchPageAt(url: string, timeoutMs = 6000): Promise<FetchedPage | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const out = await safeFetch(url, { signal: controller.signal, headers: BOT_HEADERS });
    if (!out) return null;
    if (!out.res.ok) { await out.res.body?.cancel(); return null; }
    const text = await out.res.text();
    return { html: text.slice(0, 1_000_000), url: out.url };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export interface FetchedPage {
  html: string;
  /** Adresse finale, après redirections. */
  url: string;
}
export type PageFetcher = (url: string) => Promise<FetchedPage | null>;

const WELL_KNOWN_PATHS = [
  "/about", "/about-us", "/mission", "/vision", "/values",
  "/who-we-are", "/our-story", "/team", "/what-we-do", "/impact",
];

/**
 * Les pages à lire en plus de l'accueil : d'abord les liens de la page qui présentent la structure (« à propos »,
 * « qui sommes-nous »…, qui existent puisque la page y mène), puis les chemins connus, puis les autres liens.
 */
export function pagesToRead(homeHtml: string, baseUrl: string, max = 4): string[] {
  const links = extractInternalLinks(homeHtml, baseUrl, 40);
  const isHigh = (u: string) => HIGH_VALUE_SLUGS.some((slug) => new URL(u).pathname.toLowerCase().includes(slug));
  const origin = new URL(baseUrl).origin;
  const seen = new Set<string>([baseUrl]);
  const out: string[] = [];
  for (const u of [...links.filter(isHigh), ...WELL_KNOWN_PATHS.map((p) => origin + p), ...links.filter((l) => !isHigh(l))]) {
    if (out.length >= max) break;
    if (seen.has(u)) continue;
    seen.add(u);
    out.push(u);
  }
  return out;
}

export interface SiteReading {
  /** La page d'accueil a pu être lue. */
  ok: boolean;
  /** Adresse de la page d'accueil après redirections : base des liens et images relatifs. */
  url: string;
  homeHtml: string;
  name: string | null;
  /** og:description ou description, si elle décrit vraiment la structure. */
  metaDescription: string | null;
  /** Premier vrai paragraphe de la page d'accueil. */
  paragraph: string | null;
  ogImage: string | null;
  titleTag: string | null;
  ogTitle: string | null;
  metaKeywords: string | null;
  headings: string[];
  /** Texte de la page d'accueil et des pages « à propos », « mission »… lues avec elle. */
  text: string;
  pagesVisited: number;
}

/**
 * Lit la page d'accueil, puis jusqu'à quatre pages qui présentent la structure (pagesToRead), en parallèle, chacune
 * avec son délai.
 */
export async function readSite(url: string, fetcher: PageFetcher = fetchPageAt): Promise<SiteReading> {
  const empty: SiteReading = {
    ok: false, url, homeHtml: "", name: null, metaDescription: null, paragraph: null, ogImage: null, titleTag: null,
    ogTitle: null, metaKeywords: null, headings: [], text: "", pagesVisited: 0,
  };
  if (!isReadableUrl(url)) return empty;
  const home = await fetcher(url);
  if (!home) return empty;
  const homeHtml = home.html;
  const finalUrl = home.url || url;

  const titleTag = decodeEntities(homeHtml.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1]?.trim() ?? null);
  const ogTitle = decodeEntities(getMetaContent(homeHtml, "og:title"));
  const siteName = decodeEntities(getMetaContent(homeHtml, "og:site_name"));
  const ogDesc = getMetaContent(homeHtml, "og:description") || getMetaContent(homeHtml, "description");

  const extra = await Promise.all(pagesToRead(homeHtml, finalUrl).map((u) => fetcher(u)));
  const text = [
    htmlToText(homeHtml, 12_000),
    ...extra.filter((p): p is FetchedPage => p !== null).map((p) => htmlToText(p.html, 8_000)),
  ].join(" ");

  return {
    ok: true,
    url: finalUrl,
    homeHtml,
    name: siteName || ogTitle || titleTag || null,
    metaDescription: usableDescription(decodeEntities(ogDesc)),
    paragraph: firstParagraph(homeHtml),
    ogImage: getMetaContent(homeHtml, "og:image"),
    titleTag,
    ogTitle,
    metaKeywords: decodeEntities(getMetaContent(homeHtml, "keywords")),
    headings: headings(homeHtml),
    text: decodeEntities(text) ?? "",
    pagesVisited: 1 + extra.filter(Boolean).length,
  };
}
