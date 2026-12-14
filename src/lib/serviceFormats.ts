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

/** Coche ou décoche un sujet ; l'ordre des choix est gardé, le premier restant le sujet de la demande. */
export function toggleTopic(chosen: string[], id: string): string[] {
  return chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id];
}

/**
 * Le message d'une demande portant sur plusieurs sujets (PA, 2026-12-14) : la demande n'enregistre qu'un sujet
 * (`topic_capability_id`), les autres sont rappelés en tête du message, que la personne lit avant de répondre.
 */
export function notesWithTopics(notes: string, otherTopics: string[], prefix: string): string | null {
  const text = notes.trim();
  if (!otherTopics.length) return text || null;
  const line = `${prefix} ${otherTopics.join(", ")}`;
  return text ? `${line}\n\n${text}` : line;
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

/**
 * Les sujets d'un format rangés par secteur validé (PA, 2026-12-13 : on choisit le secteur, puis la compétence) ; les
 * secteurs les plus fournis d'abord, les compétences sans secteur validé à la fin (`sectorId` null).
 */
export function topicsBySector<T extends { id: string; sector_topic_id?: string | null; sector_confirmed?: boolean | null }>(
  topics: T[],
): { sectorId: string | null; topics: T[] }[] {
  const groups = new Map<string | null, T[]>();
  for (const topic of topics) {
    const sectorId = topic.sector_confirmed && topic.sector_topic_id ? topic.sector_topic_id : null;
    groups.set(sectorId, [...(groups.get(sectorId) ?? []), topic]);
  }
  return [...groups.entries()].map(([sectorId, items]) => ({ sectorId, topics: items }))
    .sort((a, b) => (a.sectorId === null ? 1 : b.sectorId === null ? -1 : b.topics.length - a.topics.length));
}
