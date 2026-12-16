/**
 * Vue d'ensemble d'une thématique (`topic_overview`, une seule lecture avec les droits de la personne) : la base décide
 * qui figure et à quels lieux ; ces fonctions disent seulement comment l'afficher.
 */
import { normalizeHighlights, type HighlightGuild, type HighlightOrganisation, type HighlightQuest } from "@/lib/territoryHighlights";

export const ACTOR_KINDS = ["guild", "organisation", "quest"] as const;
export type ActorKind = (typeof ACTOR_KINDS)[number];

export interface TopicActor { kind: ActorKind; id: string; name: string }
export interface TopicPlace {
  id: string; name: string; name_i18n: unknown; level: string | null; slug: string | null;
  latitude: number; longitude: number; total: number; actors: TopicActor[];
}
export interface TopicPerson { user_id: string; name: string; avatar_url: string | null; headline: string | null; quests?: number }
export interface TopicCounts { guilds: number; organisations: number; quests: number; people: number; unplaced: number }
export interface TopicOverview {
  guilds: HighlightGuild[]; organisations: HighlightOrganisation[]; quests: HighlightQuest[];
  places: TopicPlace[]; stewards: TopicPerson[]; people: TopicPerson[]; counts: TopicCounts;
}

const list = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const num = (v: unknown): number => (Number.isFinite(Number(v)) ? Number(v) : 0);

export function normalizeTopicOverview(data: unknown): TopicOverview {
  const d = (data ?? {}) as Record<string, unknown>;
  const { guilds, organisations, quests } = normalizeHighlights(d);
  const counts = (d.counts ?? {}) as Record<string, unknown>;
  return {
    guilds, organisations, quests,
    places: list<TopicPlace>(d.places)
      .map((p) => ({ ...p, latitude: Number(p.latitude), longitude: Number(p.longitude), actors: list<TopicActor>(p.actors) }))
      .filter((p) => Number.isFinite(p.latitude) && Number.isFinite(p.longitude) && p.actors.length > 0),
    stewards: list<TopicPerson>(d.stewards),
    people: list<TopicPerson>(d.people),
    counts: {
      guilds: num(counts.guilds), organisations: num(counts.organisations), quests: num(counts.quests),
      people: num(counts.people), unplaced: num(counts.unplaced),
    },
  };
}

export function actorPath(actor: TopicActor): string {
  if (actor.kind === "guild") return `/guilds/${actor.id}`;
  if (actor.kind === "organisation") return `/companies/${actor.id}`;
  return `/quests/${actor.id}`;
}

/** Les acteurs d'un lieu, par type, au plus `max` noms par type. */
export function actorsByKind(actors: TopicActor[], max = 8): { kind: ActorKind; shown: TopicActor[]; more: number }[] {
  return ACTOR_KINDS.map((kind) => {
    const all = actors.filter((a) => a.kind === kind);
    return { kind, shown: all.slice(0, max), more: Math.max(0, all.length - max) };
  }).filter((g) => g.shown.length > 0);
}

export interface PlaceCluster { key: string; latitude: number; longitude: number; places: TopicPlace[]; total: number }

/**
 * Regroupe les lieux qui se chevaucheraient à l'écran. `project` donne la position en pixels au zoom courant ;
 * les lieux les plus fournis forment les groupes, les autres rejoignent le premier groupe à moins de `gap` pixels.
 */
export function clusterPlaces(places: TopicPlace[], project: (p: TopicPlace) => { x: number; y: number }, gap = 34): PlaceCluster[] {
  const groups: { x: number; y: number; places: TopicPlace[] }[] = [];
  for (const p of [...places].sort((a, b) => b.actors.length - a.actors.length)) {
    const { x, y } = project(p);
    const near = groups.find((g) => Math.hypot(g.x - x, g.y - y) < gap);
    if (near) near.places.push(p); else groups.push({ x, y, places: [p] });
  }
  return groups.map((g) => ({
    key: g.places.map((p) => p.id).join("+"),
    latitude: g.places[0].latitude, longitude: g.places[0].longitude, places: g.places,
    total: g.places.reduce((n, p) => n + p.actors.length, 0),
  }));
}

/** Les lieux que la carte cadre à l'ouverture : au-delà de 8, un lieu très éloigné des autres ne l'élargit pas au monde entier. */
export function mainPlaces(places: TopicPlace[]): TopicPlace[] {
  if (places.length <= 8) return places;
  const median = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)];
  const lat = median(places.map((p) => p.latitude));
  const lng = median(places.map((p) => p.longitude));
  const far = (p: TopicPlace) => Math.hypot(p.latitude - lat, (p.longitude - lng) * Math.cos((lat * Math.PI) / 180));
  return [...places].sort((a, b) => far(a) - far(b)).slice(0, Math.ceil(places.length * 0.9));
}
