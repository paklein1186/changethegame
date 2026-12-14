/**
 * Acteurs proposés par l'assistant, à ajouter au réseau (demandes de PA, 2026-12-14) : « Pourquoi ne pas créer les
 * entités directement ? […] Attendre de les inviter les invisibilise », puis « il faut un clic, pas de l'automatique
 * absolu ». Un acteur sans fiche reliée se retrouve (même nom ou même site, guilde ou organisation) ou reçoit sa fiche
 * sans gestionnaire, puis rejoint le réseau ou la quête, d'un clic : add_assistant_actor dans la base.
 */
import type { AssistantProposal } from "@/lib/assistantProposals";

/** La fiche qui correspond déjà à un acteur (my_assistant_actor_matches), et si la personne peut l'ajouter. */
export interface ActorMatch {
  proposal_id: string;
  entity_type: "GUILD" | "COMPANY" | null;
  entity_id: string | null;
  name: string | null;
  can_add: boolean;
}

export type ActorAction =
  | { kind: "link"; entityType: "GUILD" | "COMPANY"; entityId: string; name: string }
  | { kind: "create" };

const hasEntity = (p: AssistantProposal) => !!(p.payload.entity_id && p.payload.entity_type);

/**
 * Les acteurs encore sans fiche reliée : à ajouter (proposés, ou « à inviter » d'avant) et déjà invités à l'ancienne
 * (publiés sans fiche : markInvited les marquait ainsi). Un acteur qui a déjà sa fiche suit le parcours habituel.
 */
export function actorsToAdd(rows: AssistantProposal[]): { toAdd: AssistantProposal[]; invited: AssistantProposal[] } {
  const actors = rows.filter((p) => p.kind === "acteur" && !hasEntity(p));
  return {
    toAdd: actors.filter((p) => p.status === "pending" || p.status === "a_inviter"),
    invited: actors.filter((p) => p.status === "applied" && !p.applied_id),
  };
}

/** Ce que fera le bouton : relier la fiche trouvée, ou créer la fiche puis la relier. */
export function actorAction(match: ActorMatch | undefined): ActorAction {
  if (match?.entity_id && match.entity_type && match.name) {
    return { kind: "link", entityType: match.entity_type, entityId: match.entity_id, name: match.name };
  }
  return { kind: "create" };
}

export interface AddedActor {
  entity_type: "GUILD" | "COMPANY";
  entity_id: string;
  name: string;
  created: boolean;
  link_status: "validated" | "pending" | string;
}

/** Ajoute un acteur d'un clic : la fiche montrée à l'écran si elle existe, sinon la base la retrouve ou la crée. */
export async function addActorToNetwork(client: any, proposalId: string, action: ActorAction): Promise<AddedActor> {
  const { data, error } = await client.rpc("add_assistant_actor", {
    p_proposal_id: proposalId,
    p_entity_type: action.kind === "link" ? action.entityType : null,
    p_entity_id: action.kind === "link" ? action.entityId : null,
  });
  if (error) throw error;
  return data as AddedActor;
}

export const actorPagePath = (type: "GUILD" | "COMPANY", id: string): string =>
  `${type === "GUILD" ? "/guilds/" : "/companies/"}${id}`;

/**
 * La phrase qui dit ce qu'est l'acteur, sur sa carte (PA, 2026-12-14 : « Ajoute une phrase qui résume ce que c'est ») :
 * la première phrase de la description que l'assistant a jointe, 220 caractères au plus. Sans description, rien :
 * on n'invente pas de résumé.
 */
export function actorSummary(description: string | null | undefined, max = 220): string | null {
  const text = (description ?? "").replace(/\s+/g, " ").trim();
  if (!text) return null;
  const end = text.search(/[.!?…](\s|$)/);
  const first = end >= 0 ? text.slice(0, end + 1) : text;
  return first.length <= max ? first : `${first.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
}
