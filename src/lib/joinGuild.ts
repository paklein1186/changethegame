import { matchGuildByHost, portalHost } from "./portal";

/**
 * Page d'entrée d'une guilde, « Je veux rejoindre … ». `retour` : page du site de la guilde où revenir à la fin.
 * `siege` : jeton d'un siège reçu, déjà rempli à l'arrivée.
 */
export function joinPath(guildId: string, { retour, siege }: { retour?: string | null; siege?: string | null } = {}): string {
  const query = [siege && `siege=${encodeURIComponent(siege)}`, retour && `retour=${encodeURIComponent(retour)}`].filter(Boolean).join("&");
  return `/rejoindre/${guildId}${query ? `?${query}` : ""}`;
}

/** Jeton lu dans l'adresse ou collé par la personne : la base vérifie le reste. */
export const cleanSeatCode = (raw: string | null | undefined): string => (raw ?? "").toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 40);

/**
 * Adresse de retour acceptée seulement si elle mène, en https, au site de la guilde, à un autre site que ses admins ont
 * autorisé (version d'essai, par exemple), ou à un de leurs sous-domaines.
 */
export function safeSiteReturn(raw: string | null | undefined, website: string | null | undefined, otherSites: string[] = []): string | null {
  const host = portalHost(raw);
  if (!raw || !host || new URL(raw).protocol !== "https:") return null;
  return matchGuildByHost([website ?? null, ...otherSites].map((website_url) => ({ website_url })), host) ? new URL(raw).toString() : null;
}

/**
 * Retour vers la page de connexion d'un site sœur (accueil d'un site, qui envoie adhérer ici avant de rendre la main
 * au site). Seulement ce chemin interne, avec un identifiant de demande bien formé.
 */
export const consentReturn = (raw: string | null | undefined): string | null =>
  raw && /^\/\.lovable\/oauth\/consent\?authorization_id=[A-Za-z0-9_-]{1,200}$/.test(raw) ? raw : null;

/** Les autres sites autorisés, tels que saisis : un par ligne, avec ou sans https://. Ce qui n'est pas un site est ignoré. */
export function parseReturnSites(text: string): string[] {
  const sites = text.split(/[\s,;]+/).map((s) => portalHost(/^https?:\/\//i.test(s) ? s : `https://${s}`)).filter((h): h is string => !!h && /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(h));
  return [...new Set(sites)].map((host) => `https://${host}`);
}

/** Natures proposées à la création, dans l'ordre de l'écran. Mêmes valeurs qu'entity_kind et create_join_entity. */
export const ENTITY_KINDS = [
  "lieu", "collectif", "reseau", "partenaire_territorial", "association", "cooperative", "acteur_prive", "acteur_public", "fondation", "enseignement", "autre",
] as const;
export type EntityKind = (typeof ENTITY_KINDS)[number];
/** Natures qui ont une organisation pour fiche ; les autres sont des guildes. */
export const ORGANISATION_KINDS: EntityKind[] = ENTITY_KINDS.filter((k) => !["lieu", "collectif", "reseau"].includes(k));

export interface JoinEntity { entity_type: "GUILD" | "COMPANY"; id: string; name: string; kind: EntityKind | null; is_mine: boolean; can_order: boolean; has_seats: boolean }

/**
 * Ce que l'écran annonce avant de payer ; le serveur recalcule tout (seatQuote). Au nom d'une entité, qui n'est pas
 * encore adhérent occupe un des sièges « membres ».
 */
export function seatTotal(unitCents: number, c: { forEntity: boolean; members: number; tiers: number; alreadyMember: boolean }) {
  const members = c.forEntity ? c.members : c.alreadyMember ? 0 : 1;
  const ownSeatMissing = c.forEntity && !c.alreadyMember && members < 1;
  const quantity = members + c.tiers;
  return { quantity, amountCents: unitCents * quantity, ok: quantity > 0 && quantity <= 500 && !ownSeatMissing };
}

export function planIsActive(p: { status: string; current_period_end: string | null; membership_expires_at: string | null }, now = Date.now()): boolean {
  const end = p.current_period_end ?? p.membership_expires_at;
  return ["active", "grace"].includes(p.status) && (!end || Date.parse(end) > now);
}

/** Une formule de « Mon adhésion » (/rejoindre), telle que la personne la voit. */
export interface MembershipPlanRow {
  plan_code: string; status: string; current_period_end: string | null; membership_expires_at: string | null;
  cancel_at_period_end?: boolean | null; stripe_subscription_id?: string | null; payer_user_id?: string | null;
}

/**
 * Comment se termine une formule : renouvelée par carte (la personne qui paie peut l'arrêter), arrêtée (elle peut la
 * reprendre), ou valable jusqu'à une date (virement, code, siège : rien ne se renouvelle tout seul).
 */
export function planRenewal(p: MembershipPlanRow, userId: string): { kind: "renews" | "stops" | "until" | "open"; end: string | null; canToggle: boolean } {
  const end = p.current_period_end ?? p.membership_expires_at;
  const card = !!p.stripe_subscription_id?.startsWith("sub_");
  const canToggle = card && p.payer_user_id === userId && p.status !== "grace";
  if (!end) return { kind: "open", end: null, canToggle: false };
  if (card && !p.cancel_at_period_end) return { kind: "renews", end, canToggle };
  if (card) return { kind: "stops", end, canToggle };
  return { kind: "until", end, canToggle: false };
}
