/**
 * Arrivée depuis un site sœur (ex. troistiers.space) qui utilise changethegame comme connexion unique.
 *
 * Parcours : le site envoie vers l'autorisation OAuth → page de consentement de changethegame. Sans session,
 * celle-ci mémorise d'où vient la personne (referrer) et l'envoie sur /portail : créer un compte ou se
 * connecter, en français, sans passer par l'onboarding complet. Une fois connectée, la page de consentement
 * reconnaît la guilde du site (son site web) et propose de la rejoindre ou d'y adhérer, puis renvoie vers le site.
 * La page « Rejoindre » d'une guilde (/rejoindre/<id>) se sert de la même connexion, sans consentement OAuth.
 */

export const PORTAL_STORAGE_KEY = "ctg.portal";
// Au-delà, le parcours est considéré comme abandonné : l'application reprend son comportement habituel.
const PORTAL_TTL_MS = 2 * 60 * 60 * 1000;

export interface PortalContext {
  /** Page à rouvrir une fois connecté : consentement OAuth ou « Rejoindre » (chemin de cette application). */
  next: string;
  /** Domaine du site d'où vient la personne, sans « www. » (indice pour reconnaître la guilde). */
  host: string | null;
  since: number;
}

/** Domaine d'une adresse, en minuscules et sans « www. » ; null si l'adresse n'est pas lisible. */
export function portalHost(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "") || null;
  } catch {
    return null;
  }
}

const JOIN_NEXT = /^\/rejoindre\/([0-9a-f-]{36})(\?(siege=[A-Z0-9-]{1,40}&?)?(retour=[\w%.~!*'()-]+)?)?$/;

/** Seules destinations acceptées après connexion : le consentement OAuth de cette application, ou la page « Rejoindre ». */
export function isSafePortalNext(next: string | null | undefined): next is string {
  return typeof next === "string" && (/^\/\.lovable\/oauth\/consent\?authorization_id=[\w-]+(&[\w%=.-]*)*$/.test(next) || JOIN_NEXT.test(next));
}

/** La guilde à rejoindre, si la personne vient de la page « Rejoindre ». */
export function portalJoinGuildId(next: string | null | undefined): string | null {
  return next?.match(JOIN_NEXT)?.[1] ?? null;
}

// Stockage local, pas de session : le lien de confirmation par e-mail s'ouvre souvent dans un nouvel onglet.
const storage = (): Storage | null => {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
};

export function savePortal(ctx: Omit<PortalContext, "since">, now = Date.now()): void {
  if (!isSafePortalNext(ctx.next)) return;
  try {
    storage()?.setItem(PORTAL_STORAGE_KEY, JSON.stringify({ ...ctx, since: now }));
  } catch { /* navigation privée : le parcours marche quand même, sans reprise automatique */ }
}

export function readPortal(now = Date.now()): PortalContext | null {
  try {
    const raw = storage()?.getItem(PORTAL_STORAGE_KEY);
    if (!raw) return null;
    const ctx = JSON.parse(raw) as PortalContext;
    if (!isSafePortalNext(ctx.next) || typeof ctx.since !== "number" || now - ctx.since > PORTAL_TTL_MS) return null;
    return ctx;
  } catch {
    return null;
  }
}

export function clearPortal(): void {
  try {
    storage()?.removeItem(PORTAL_STORAGE_KEY);
  } catch { /* rien à faire */ }
}

/**
 * Domaine de base à chercher dans les sites web des guildes : les deux derniers éléments
 * (new.troistiers.space → troistiers.space), pour retrouver les guildes candidates.
 */
export function portalBaseDomain(host: string | null): string | null {
  if (!host) return null;
  return host.split(".").slice(-2).join(".");
}

/**
 * La guilde dont le site web correspond au site sœur : même domaine, ou un de ses sous-domaines
 * (une version d'essai sur new.troistiers.space reste reconnue comme Trois-Tiers, site troistiers.space).
 * Le plus précis l'emporte si plusieurs guildes conviennent.
 */
export function matchGuildByHost<T extends { website_url: string | null }>(guilds: T[], host: string | null): T | null {
  if (!host) return null;
  const candidates = guilds
    .map((g) => ({ g, site: portalHost(g.website_url) }))
    .filter(({ site }) => !!site && (host === site || host.endsWith(`.${site}`)))
    .sort((a, b) => b.site!.length - a.site!.length);
  return candidates[0]?.g ?? null;
}

export interface PlanPrice { base_amount_cents: number | null; currency: string | null; billing_interval: string | null }

/** « 30 € / an », « 5 € / mois » ; chaîne vide si le montant n'est pas fixé. */
export function formatPlanPrice(plan: PlanPrice, locale = "fr"): string {
  if (plan.base_amount_cents == null) return "";
  const amount = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: (plan.currency || "eur").toUpperCase(),
    maximumFractionDigits: plan.base_amount_cents % 100 === 0 ? 0 : 2,
  }).format(plan.base_amount_cents / 100);
  const per = plan.billing_interval === "month" ? (locale.startsWith("fr") ? "mois" : "month") : plan.billing_interval === "year" ? (locale.startsWith("fr") ? "an" : "year") : "";
  return per ? `${amount} / ${per}` : amount;
}

/**
 * Adresse de retour vers le site sœur, avec la page où l'envoyer ensuite (ex. le paiement de la formule
 * choisie). Le site lit `ctg_suite` et ne suit qu'un chemin interne.
 */
export function withSiteNext(redirectUrl: string, sitePath: string | null): string {
  if (!sitePath) return redirectUrl;
  try {
    const u = new URL(redirectUrl);
    u.searchParams.set("ctg_suite", sitePath);
    return u.toString();
  } catch {
    return redirectUrl;
  }
}

export interface ProfilePlan { code: string; badge_codes: string[] | null }

/**
 * Profils proposés à « Qui êtes-vous ? » : un par badge des formules (citoyen, accompagnant, lieu…), dans l'ordre
 * des formules ; chaque profil garde ses formules, seules montrées ensuite à l'adhésion.
 * Une formule sans badge forme son propre profil.
 */
export function groupPlansByProfile<T extends ProfilePlan>(plans: T[]): { code: string; plans: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const plan of plans) {
    const key = plan.badge_codes?.[0] ?? `plan:${plan.code}`;
    groups.set(key, [...(groups.get(key) ?? []), plan]);
  }
  return [...groups].map(([code, list]) => ({ code, plans: list }));
}

/**
 * Personne déjà connue de la guilde du site sœur (membre ou adhérente, nom donné) : la page de consentement
 * rend la main au site sans rejouer l'accueil (nom, « devenir membre »). Seuil : niveau 2 de `guild_member_level`.
 */
export function portalKnownMember(level: unknown, name: string | null | undefined): boolean {
  return typeof level === "number" && level >= 2 && !!name?.trim();
}

/**
 * Demande de connexion périmée ou déjà utilisée : le serveur répond « authorization not found » (ou « expired »).
 * Le plus souvent après un détour long (paiement, profil) : il suffit de relancer la connexion depuis le site.
 */
export function isStaleAuthorization(message: string | null | undefined): boolean {
  return !!message && /not found|expired|already (been )?(used|approved|processed)|invalid authorization/i.test(message);
}
