import { matchGuildByHost, portalHost } from "./portal";
import type { PackType } from "./membershipPacks";

/** Page d'entrée d'une guilde, « Je veux rejoindre … ». `retour` : page du site de la guilde où revenir à la fin. */
export function joinPath(guildId: string, retour?: string | null): string {
  return `/rejoindre/${guildId}${retour ? `?retour=${encodeURIComponent(retour)}` : ""}`;
}

/**
 * Adresse de retour acceptée seulement si elle mène, en https, au site de la guilde, à un autre site que ses admins ont
 * autorisé (version d'essai, par exemple), ou à un de leurs sous-domaines.
 */
export function safeSiteReturn(raw: string | null | undefined, website: string | null | undefined, otherSites: string[] = []): string | null {
  const host = portalHost(raw);
  if (!raw || !host || new URL(raw).protocol !== "https:") return null;
  return matchGuildByHost([website ?? null, ...otherSites].map((website_url) => ({ website_url })), host) ? new URL(raw).toString() : null;
}

/** Les autres sites autorisés, tels que saisis : un par ligne, avec ou sans https://. Ce qui n'est pas un site est ignoré. */
export function parseReturnSites(text: string): string[] {
  const sites = text.split(/[\s,;]+/).map((s) => portalHost(/^https?:\/\//i.test(s) ? s : `https://${s}`)).filter((h): h is string => !!h && /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(h));
  return [...new Set(sites)].map((host) => `https://${host}`);
}

/** « Pour qui ? » : chaque réponse mène à un ou plusieurs packs. */
export const JOIN_AUDIENCES = ["me", "place", "organisation", "network"] as const;
export type JoinAudience = (typeof JOIN_AUDIENCES)[number];

const AUDIENCE: Record<PackType, JoinAudience> = {
  adherent: "me", lieu: "place", organisation: "organisation", acteur_public: "organisation", acteur_prive: "organisation", reseau: "network",
};

/** Réponses possibles dans cette guilde, avec leurs packs : une réponse sans pack n'est pas proposée. */
export function joinAudiences<T extends { pack_type: PackType }>(packs: T[]): { key: JoinAudience; packs: T[] }[] {
  return JOIN_AUDIENCES.map((key) => ({ key, packs: packs.filter((p) => AUDIENCE[p.pack_type] === key) })).filter((a) => a.packs.length > 0);
}

/** Ce que la personne doit désigner pour son pack : un lieu (une guilde « lieu physique »), une organisation, ou rien. */
export function packEntityType(type: PackType): "GUILD" | "COMPANY" | null {
  return type === "adherent" ? null : type === "lieu" ? "GUILD" : "COMPANY";
}

/** Un réseau local n'a pas toujours d'organisation : il peut la désigner plus tard. */
export const packEntityOptional = (type: PackType): boolean => type === "reseau";
export const isTerritorialActor = (type: PackType): boolean => type === "acteur_public" || type === "acteur_prive";

/** Même liste que la base (guild_pack_entities.territory_scale). */
export const TERRITORY_SCALES = ["commune", "intercommunalite", "province", "bassin_de_vie"] as const;
export type TerritoryScale = (typeof TERRITORY_SCALES)[number];

export type BadgeState = "active" | "pending" | "refused";

/** État d'un badge donné par un pack en cours. */
export function badgeState(needsValidation: boolean, decision: string | null | undefined): BadgeState {
  if (!needsValidation || decision === "accepted") return "active";
  return decision === "refused" ? "refused" : "pending";
}

export function planIsActive(p: { status: string; current_period_end: string | null; membership_expires_at: string | null }, now = Date.now()): boolean {
  const end = p.current_period_end ?? p.membership_expires_at;
  return ["active", "grace"].includes(p.status) && (!end || Date.parse(end) > now);
}
