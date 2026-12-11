/**
 * Ce que la page de vérification propose pour l'organisation d'un dossier d'intégration (décisions de PA du 2026-12-10) :
 * une guilde qui existe déjà n'est jamais recréée. Si la personne l'administre, les quêtes s'y ajoutent ;
 * si c'est une fiche importée, elle la revendique d'abord ; sinon ce sont ses administrateurs qui valident.
 */
export interface OrgMatch {
  id: string;
  name: string;
  website_url: string | null;
  town: string | null;
  same: boolean;
  i_am_admin: boolean;
  claimable: boolean;
}

export type OrgDecision =
  | { kind: "create" }
  | { kind: "link"; guild: OrgMatch }
  | { kind: "claim"; guild: OrgMatch }
  | { kind: "ask_admins"; guild: OrgMatch };

/** Le choix « nouvelle guilde » de la page. */
export const NEW_GUILD = "new";

/**
 * Décide à partir des guildes trouvées et du choix de la personne : `undefined` tant qu'elle n'a rien choisi
 * (la guilde de même nom ou même site s'impose alors), `NEW_GUILD`, ou l'id d'une guilde proche qu'elle reconnaît.
 * Une guilde de même nom ou de même site ne peut pas être écartée au profit d'une nouvelle.
 */
export function decideOrganisation(matches: OrgMatch[], choice?: string): OrgDecision {
  const same = matches.find((m) => m.same);
  const chosen = same ?? (choice && choice !== NEW_GUILD ? matches.find((m) => m.id === choice) : undefined);
  if (!chosen) return { kind: "create" };
  if (chosen.i_am_admin) return { kind: "link", guild: chosen };
  if (chosen.claimable) return { kind: "claim", guild: chosen };
  return { kind: "ask_admins", guild: chosen };
}

/** Guildes proches, proposées à la personne quand aucune n'a le même nom ni le même site. */
export function closeMatches(matches: OrgMatch[]): OrgMatch[] {
  return matches.some((m) => m.same) ? [] : matches;
}

/** Seules la création d'une guilde et l'ajout à une guilde que la personne administre se valident ici. */
export function canValidate(decision: OrgDecision): boolean {
  return decision.kind === "create" || decision.kind === "link";
}

/**
 * Un projet du dossier qui existe déjà comme quête ou comme guilde (même nom, décision de PA du 11/12) : il est
 * rattaché à la guilde du dossier plutôt que recréé, sauf si la personne choisit d'en créer une nouvelle.
 */
export interface ProjectMatch {
  idx: number;
  kind: "quest" | "guild";
  id: string;
  name: string;
  status: string | null;
  i_am_admin: boolean;
}

/** Le choix « créer une nouvelle quête » pour un projet. */
export const NEW_QUEST = "new";

export type ProjectDecision =
  | { kind: "create" }
  | { kind: "link_quest"; match: ProjectMatch }
  | { kind: "link_guild"; match: ProjectMatch };

/**
 * Correspondances d'un projet, sans la guilde du dossier elle-même : une guilde d'abord (un projet qui est déjà
 * une guilde est un réseau à part entière), puis les quêtes en cours avant les quêtes terminées.
 */
export function projectMatches(all: ProjectMatch[], idx: number, ownGuildId?: string): ProjectMatch[] {
  const done = (m: ProjectMatch) => (m.status === "COMPLETED" || m.status === "CANCELLED" ? 1 : 0);
  return all
    .filter((m) => m.idx === idx && !(m.kind === "guild" && m.id === ownGuildId))
    .sort((a, b) => (a.kind === b.kind ? done(a) - done(b) : a.kind === "guild" ? -1 : 1));
}

/** Sans choix, le projet est rattaché à la première correspondance ; `NEW_QUEST` le crée quand même. */
export function decideProject(matches: ProjectMatch[], choice?: string): ProjectDecision {
  if (choice === NEW_QUEST) return { kind: "create" };
  const chosen = (choice && matches.find((m) => m.id === choice)) || matches[0];
  if (!chosen) return { kind: "create" };
  return chosen.kind === "quest" ? { kind: "link_quest", match: chosen } : { kind: "link_guild", match: chosen };
}
