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
 * (la guilde de même nom ou même site s'impose alors), `NEW_GUILD`, ou l'id d'une guilde qu'elle reconnaît (proche,
 * ou cherchée par elle). `NEW_GUILD` vaut aussi « ce n'est pas la même » face à une guilde de même nom ou de même site
 * (décision de PA du 2026-12-13 : deux structures peuvent porter le même nom).
 */
export function decideOrganisation(matches: OrgMatch[], choice?: string): OrgDecision {
  if (choice === NEW_GUILD) return { kind: "create" };
  const chosen = (choice ? matches.find((m) => m.id === choice) : undefined) ?? matches.find((m) => m.same);
  if (!chosen) return { kind: "create" };
  if (chosen.i_am_admin) return { kind: "link", guild: chosen };
  if (chosen.claimable) return { kind: "claim", guild: chosen };
  return { kind: "ask_admins", guild: chosen };
}

/** Guildes proposées à la personne : celles de même nom ou de même site d'abord, puis les noms proches. */
export function orgOptions(matches: OrgMatch[]): OrgMatch[] {
  return [...matches.filter((m) => m.same), ...matches.filter((m) => !m.same)];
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

/**
 * Porteur du dossier (décision de PA du 2026-12-12) : une guilde rassemble un réseau ou un collectif et lui donne
 * des outils d'interaction (rencontres, décisions) ; une organisation est une structure qui gagne en visibilité,
 * en partenariats ou en financements (entreprise, banque éthique, fondation, collectivité). « Les deux » crée
 * l'organisation et la guilde de sa communauté, reliées.
 */
export type Holder = "guilde" | "organisation" | "les_deux";
export const holderHasGuild = (h: Holder) => h !== "organisation";
export const holderHasCompany = (h: Holder) => h !== "guilde";

/** Guilde ou organisation de même nom qu'un acteur du dossier, ou que l'organisation porteuse. */
export interface ActorMatch {
  idx: number;
  entity_type: "GUILD" | "COMPANY";
  id: string;
  name: string;
  i_am_admin: boolean;
}

/** L'organisation porteuse : une organisation de même nom n'est pas recréée, sauf si la personne dit que ce n'est pas la même. */
export type CompanyDecision =
  | { kind: "create" }
  | { kind: "link"; company: ActorMatch }
  | { kind: "ask_admins"; company: ActorMatch };

/** Le choix « nouvelle organisation » (ce n'est pas la même). */
export const NEW_COMPANY = "new";

export function decideCompany(matches: ActorMatch[], choice?: string): CompanyDecision {
  if (choice === NEW_COMPANY) return { kind: "create" };
  const companies = matches.filter((m) => m.entity_type === "COMPANY");
  const same = (choice ? companies.find((m) => m.id === choice) : undefined) ?? companies[0];
  if (!same) return { kind: "create" };
  return same.i_am_admin ? { kind: "link", company: same } : { kind: "ask_admins", company: same };
}

/** Le dossier se valide ici seulement si chaque fiche porteuse se crée ou appartient déjà à la personne. */
export function canValidateHolder(holder: Holder, guild: OrgDecision, company: CompanyDecision): boolean {
  return (!holderHasGuild(holder) || canValidate(guild)) && (!holderHasCompany(holder) || company.kind !== "ask_admins");
}

/** Rôle d'un acteur dans le dossier → type de lien d'une quête (guild_entity_links.link_type). */
export const ACTOR_LINK_TYPE: Record<string, "funder" | "partner" | "sponsor" | "place_concerned"> = {
  financeur: "funder",
  partenaire: "partner",
  sponsor: "sponsor",
  lieu: "place_concerned",
};

/** Le choix « ce n'est pas la même » pour un acteur qui a pourtant une fiche de même nom : la sienne est créée. */
export const INVITE_ACTOR = "invite";

export type ActorDecision = { kind: "link"; match: ActorMatch } | { kind: "invite" };

/**
 * Un acteur qui existe déjà est relié aux quêtes qu'il soutient, en attente de son accord ; un acteur absent reçoit
 * une fiche sans gestionnaire, qu'il revendique. Une organisation passe avant une guilde de même nom.
 */
export function decideActor(all: ActorMatch[], idx: number, choice?: string): ActorDecision {
  if (choice === INVITE_ACTOR) return { kind: "invite" };
  const found = actorMatches(all, idx);
  const chosen = (choice && found.find((m) => m.id === choice)) || found[0];
  return chosen ? { kind: "link", match: chosen } : { kind: "invite" };
}

export function actorMatches(all: ActorMatch[], idx: number): ActorMatch[] {
  return all.filter((m) => m.idx === idx).sort((a, b) => (a.entity_type === b.entity_type ? 0 : a.entity_type === "COMPANY" ? -1 : 1));
}

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Les projets du dossier qu'un acteur soutient, retrouvés par leur titre. */
export function actorProjectIndexes(projets: string[], titles: string[]): number[] {
  const wanted = new Set(projets.map(norm).filter(Boolean));
  return titles.flatMap((title, i) => (wanted.has(norm(title)) ? [i] : []));
}

/**
 * L'id de la fiche à créer pour un acteur sans fiche : le même pour un dossier et un acteur, d'un affichage à l'autre,
 * pour que le texte d'invitation, copié avant la validation, mène à la fiche qui sera créée.
 */
export function actorCompanyId(draftId: string, actorIndex: number): string {
  const seed = `${draftId}:acteur:${actorIndex}`;
  const words = [0x811c9dc5, 0x01000193, 0x9e3779b9, 0x85ebca6b].map((h0) => {
    let h = h0 >>> 0;
    for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 0x01000193 + h0) >>> 0;
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
    return (Math.imul(h ^ (h >>> 13), 0xc2b2ae35) ^ (h >>> 16)) >>> 0;
  });
  const hex = words.map((w) => w.toString(16).padStart(8, "0")).join("").split("");
  hex[12] = "4";
  hex[16] = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  const s = hex.join("");
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}
