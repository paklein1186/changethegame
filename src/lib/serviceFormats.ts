import { capabilitySimilarity, MERGE_THRESHOLD } from "@/lib/capabilityMerge";

/**
 * Services par format (décisions de PA, 2026-12-12, migration 20270115170000_service_formats.sql) : chaque
 * personne qui a des compétences confirmées a un « Échange découverte » (30 min, gratuit, publié d'office) et un
 * « Accompagnement » (2 h, éteint tant qu'elle n'a pas fixé son prix) ; le demandeur choisit le sujet parmi ses
 * compétences. Une compétence n'a son propre service que si la personne la coche « offre à part ».
 */
export const SERVICE_FORMATS = ["decouverte", "accompagnement"] as const;
export type ServiceFormat = (typeof SERVICE_FORMATS)[number];

export function serviceFormat(svc: { format?: string | null } | null | undefined): ServiceFormat | null {
  return SERVICE_FORMATS.find((f) => f === svc?.format) ?? null;
}

/** Le sujet demandé dans l'adresse (`?sujet=<id de compétence>`), parmi les compétences proposées. */
export function topicFromSearch(search: string, topicIds: string[]): string | null {
  const id = new URLSearchParams(search).get("sujet");
  return id && topicIds.includes(id) ? id : null;
}

export interface Offer { title: string; kind: "service" | "skill" }

/**
 * L'offre existante la plus proche d'un nouveau titre de service, si elle l'est assez pour qu'un service de plus
 * ne soit pas « réellement différenciant » (même mesure que les doublons de compétences).
 */
export function closestOffer(title: string, offers: Offer[]): Offer | null {
  const t = title.trim();
  if (t.length < 3) return null;
  let best: Offer | null = null;
  let bestScore = 0;
  for (const o of offers) {
    const score = o.title.trim().toLowerCase() === t.toLowerCase() ? 1 : capabilitySimilarity(t, o.title);
    if (score > bestScore) { best = o; bestScore = score; }
  }
  return bestScore >= MERGE_THRESHOLD ? best : null;
}
