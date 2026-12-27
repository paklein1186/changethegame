/**
 * « Mes parcours » : un parcours par cas d'arrivée, lu par `my_journeys()` (étapes calculées en base, jamais cochées).
 * Ici seulement l'ordre, la prochaine étape et le lien qui permet de la faire. Une étape « en attente » dépend de
 * quelqu'un d'autre (une décision, une première demande) : elle s'affiche sans lien.
 */
import { completionHref } from "@/lib/entityCompletion";

export type JourneyKind = "member" | "seats" | "claim" | "network" | "quest" | "skills" | "profile" | "initiative";

/** `skipped` : la personne a passé l'étape (journey_step_skips). Elle n'est pas faite, seulement plus demandée. */
export interface JourneyStep { key: string; done: boolean; skipped?: boolean }

export interface Journey {
  journey: JourneyKind;
  context_type: string;
  context_id: string | null;
  context_name: string | null;
  ref_id: string | null;
  ref_name: string | null;
  steps: JourneyStep[];
  started_at: string | null;
}

export const JOURNEY_KINDS: JourneyKind[] = ["member", "seats", "claim", "network", "quest", "skills", "profile", "initiative"];

/** Étapes qui attendent quelqu'un d'autre : rien à faire, sinon patienter. */
const WAITING = new Set(["claim.accepted", "skills.first_booking"]);

// Le connecteur MCP réutilise isWaiting et stepHref : esbuild efface les annotations, les paramètres gardent une
// valeur par défaut typée.
const ANY = (): any => JSON.parse("null");

export function isWaiting(j: Journey = ANY(), step: JourneyStep = ANY()): boolean {
  return WAITING.has(`${j.journey}.${step.key}`);
}

/**
 * Étapes facultatives (PA, 2026-12-13) : publier des besoins quand il n'y a pas encore de quête, ou inviter des membres
 * quand personne n'est encore sur la plateforme, ne doit pas laisser un parcours inachevé. Elles s'affichent, mais un
 * parcours dont il ne reste qu'elles est terminé, et elles ne comptent pas dans l'avancement.
 */
const OPTIONAL = new Set([
  "network.first_quest", "network.first_needs",
  "initiative.members", "initiative.team", "initiative.first_need",
  "quest.team", "quest.needs",
]);

export function isOptional(j: Journey = ANY(), step: JourneyStep = ANY()): boolean {
  return OPTIONAL.has(`${j.journey}.${step.key}`);
}

/**
 * Une étape compte dans le parcours tant qu'elle n'est ni facultative ni passée (PA, 2026-12-13 : une quête sans
 * image à proposer ne doit pas rester à l'écran ; on peut passer n'importe quelle étape et la reprendre).
 */
export function isRequired(j: Journey = ANY(), step: JourneyStep = ANY()): boolean {
  return !isOptional(j, step) && !step.skipped;
}

/** La prochaine étape à faire, jamais une étape facultative ou passée. */
export function nextStep(j: Journey): JourneyStep | undefined {
  return j.steps.find((s) => !s.done && isRequired(j, s));
}

/** L'avancement sur les étapes obligatoires et non passées seulement. */
export function progress(j: Journey): { done: number; total: number } {
  const required = j.steps.filter((s) => isRequired(j, s));
  return { done: required.filter((s) => s.done).length, total: required.length };
}

function entitySettings(type = "", id = ""): string {
  return type === "COMPANY" ? `/companies/${id}/settings` : `/guilds/${id}/settings?tab=identity`;
}

/**
 * La page de ce dont parle le parcours (quête, guilde, organisation), pour la consulter depuis la carte
 * (PA, 2026-12-13 : sans elle, une carte « Votre initiative : … » arrivait sans qu'on sache où elle mène).
 * null pour ses propres parcours (profil, brouillon).
 */
export function entityHref(j: Journey = ANY()): string | null {
  const id = j.context_id;
  if (!id) return null;
  switch (j.context_type) {
    case "QUEST": return `/quests/${id}`;
    case "GUILD": return `/guilds/${id}`;
    case "COMPANY": return `/companies/${id}`;
    default: return null;
  }
}

/** Le lien qui permet de faire une étape ; null quand elle attend quelqu'un d'autre. */
export function stepHref(j: Journey = ANY(), step: JourneyStep = ANY(), userId = ""): string | null {
  if (isWaiting(j, step)) return null;
  const id = j.context_id ?? "";
  switch (`${j.journey}.${step.key}`) {
    case "member.introduce": return `/guilds/${id}?tab=activity&section=discussions`;
    case "member.follow_quest": return `/guilds/${id}?tab=work`;
    case "seats.assign":
    case "seats.confirm": return `/rejoindre/${j.ref_id ?? ""}`;
    case "seats.entity_profile": return entitySettings(j.context_type, id);
    case "claim.profile": return entitySettings("GUILD", id);
    case "claim.first_quest": return `/guilds/${id}/quests/new`;
    case "network.validated": return j.ref_id ? `/integrer/${j.ref_id}` : null;
    case "network.profile": return j.context_type === "GUILD" ? entitySettings("GUILD", id) : null;
    case "network.first_needs": return j.context_type === "GUILD" ? `/guilds/${id}?tab=work` : null;
    case "network.first_quest": return j.context_type === "GUILD" ? `/guilds/${id}/quests/new` : null;
    case "quest.team": return `/quests/${id}/settings?tab=register`;
    case "quest.needs_reviewed": return `/quests/${id}?tab=explore`;
    // Les besoins se publient dans Activité › Opportunités : l'onglet Travail n'en a pas (audit UX du 28/12).
    case "quest.needs": return `/quests/${id}?tab=opportunities`;
    case "skills.confirm": return `/users/${userId}`;
    case "skills.service": return "/services/new";
    case "skills.availability": return "/work?tab=services";
    // Votre profil, complété à son rythme après l'ouverture du compte.
    case "profile.name":
    case "profile.photo": return "/me?tab=profile";
    // Pulse lit le profil LinkedIn ou un CV et propose de compléter le profil ; sa bannière d'accueil n'était plus affichée.
    case "profile.linkedin": return "/profile/enrich";
    case "profile.territory":
    case "profile.interests": return "/me?tab=houses";
    // Votre initiative (guilde ou lieu, quête hors guilde, organisation).
    // Présentation, image et premier besoin s'ouvrent sur la vue d'ensemble, avec une proposition à valider
    // (« À compléter », PA 2026-12-14) : les réglages laissaient la personne sans savoir quoi faire.
    case "initiative.presentation":
    case "initiative.picture":
    case "initiative.first_need": return completionHref(j.context_type, id, step.key);
    case "initiative.members": return `/guilds/${id}/settings?tab=members`;
    case "initiative.team": return `/quests/${id}/settings?tab=register`;
    default: return null;
  }
}

/** Écarte les parcours inconnus ou terminés ; les plus récents d'abord. */
export function sortJourneys(rows: Journey[]): Journey[] {
  return rows
    .filter((j) => JOURNEY_KINDS.includes(j.journey) && Array.isArray(j.steps) && j.steps.some((s) => !s.done && isRequired(j, s)))
    .sort((a, b) => (b.started_at ?? "").localeCompare(a.started_at ?? ""));
}

export type JourneyItem = { kind: "one"; journey: Journey } | { kind: "networks"; journeys: Journey[] };

/**
 * Les réseaux intégrés tiennent dans une seule carte dès qu'il y en a deux (PA, 2026-12-13) : une personne qui intègre
 * dix réseaux voyait dix cartes presque identiques, toutes à « Ajouter des besoins ». La carte prend la place du plus
 * récent ; les autres parcours gardent leur carte et leur ordre.
 */
export function groupJourneys(rows: Journey[]): JourneyItem[] {
  const networks = rows.filter((j) => j.journey === "network");
  if (networks.length < 2) return rows.map((journey) => ({ kind: "one", journey }));
  const items: JourneyItem[] = [];
  for (const journey of rows) {
    if (journey.journey !== "network") items.push({ kind: "one", journey });
    else if (journey === networks[0]) items.push({ kind: "networks", journeys: networks });
  }
  return items;
}

/** Ancre de « Mes parcours » sur l'accueil ; l'ancienne page des jalons (/me/milestones) y mène. */
export const JOURNEYS_ANCHOR = "parcours";
export const JOURNEYS_HREF = `/#${JOURNEYS_ANCHOR}`;
