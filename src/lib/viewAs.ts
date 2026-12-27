/**
 * « Voir en tant que » (PA, 2026-12-15) : l'admin d'une guilde ou le responsable d'une quête regarde sa page
 * comme son équipe (Admin), comme un membre ordinaire (Membre) ou comme un visiteur sans compte (Public).
 *
 * - Public lit les données avec un client Supabase sans session (src/lib/anonSupabase.ts) : la RLS d'un anonyme
 *   décide, c'est la seule vue exacte.
 * - Membre est une simulation à l'écran : on ne joue jamais un autre compte, on recalcule les règles de la page avec
 *   un niveau supposé (N2 dans une guilde, `contributeur` dans une quête). Les lectures restent celles de l'admin.
 * - En aperçu, rien ne s'écrit : ni action, ni visite, ni traduction automatique.
 *
 * Ce fichier ne contient que la logique pure : lecture du paramètre, droit à l'aperçu, droits supposés, onglets.
 */

export type ViewAs = "admin" | "membre" | "public";
export type PreviewMode = Exclude<ViewAs, "admin">;

/** Paramètre d'adresse, pour partager un lien d'aperçu. */
export const VIEW_AS_PARAM = "vue";
export const VIEW_AS_OPTIONS: readonly ViewAs[] = ["admin", "membre", "public"];

/** Niveau supposé de la vue Membre dans une guilde (guild_member_level : membre = 2). */
export const SIMULATED_GUILD_LEVEL = 2;
/** Niveau d'accès supposé de la vue Membre dans une quête (registre : suivi, contributeur, equipe, lead). */
export const SIMULATED_QUEST_ACCESS_LEVEL = "contributeur";
/** quest_member_level d'un contributeur (5 lead, 4 équipe, 3 contributeur, 2 suivi). */
export const SIMULATED_QUEST_LEVEL = 3;

export function parseViewAs(raw: string | null | undefined): ViewAs | null {
  const v = (raw ?? "").trim().toLowerCase();
  return (VIEW_AS_OPTIONS as readonly string[]).includes(v) ? (v as ViewAs) : null;
}

/**
 * Le mode d'aperçu réellement appliqué : seulement pour qui administre l'entité. Pour toute autre personne,
 * un lien `?vue=…` n'a aucun effet (null = sa vue normale).
 */
export function previewModeFor(raw: string | null | undefined, canAdminister: boolean): PreviewMode | null {
  if (!canAdminister) return null;
  const v = parseViewAs(raw);
  return v === "membre" || v === "public" ? v : null;
}

/** Ce que montre le sélecteur : la vue en cours (Admin quand aucun aperçu n'est actif). */
export function currentViewAs(mode: PreviewMode | null): ViewAs {
  return mode ?? "admin";
}

/** Nouveaux paramètres d'adresse pour une vue : Admin retire le paramètre, les autres le posent. */
export function withViewAs(params: URLSearchParams, view: ViewAs): URLSearchParams {
  const next = new URLSearchParams(params);
  if (view === "admin") next.delete(VIEW_AS_PARAM);
  else next.set(VIEW_AS_PARAM, view);
  return next;
}

/** En aperçu, aucune écriture : ni bouton d'action, ni visite, ni trace. */
export function canWriteInView(mode: PreviewMode | null): boolean {
  return mode === null;
}

// ─── Guildes ─────────────────────────────────────────────────────────────────

export interface GuildViewer {
  isLoggedIn: boolean;
  isMember: boolean;
  isAdmin: boolean;
  /** Rôle dans guild_members (ADMIN, MEMBER…), null sans adhésion. */
  role: string | null;
  /** Cotisation à jour (guildDuesGate) ; undefined quand la guilde n'a pas de règle de cotisation. */
  duesInOrder: boolean | undefined;
}

/**
 * Les droits que la page applique selon qui regarde. Vue Membre : un membre ordinaire (N2, rôle MEMBER), adhérent
 * à jour quand la guilde a des cotisations (c'est ainsi qu'on y entre : « Adhérer »). Vue Public : personne.
 */
export function guildViewer(mode: PreviewMode | null, real: GuildViewer, opts: { hasDuesRules: boolean }): GuildViewer {
  if (mode === "membre") {
    return { isLoggedIn: true, isMember: true, isAdmin: false, role: "MEMBER", duesInOrder: opts.hasDuesRules ? true : undefined };
  }
  if (mode === "public") {
    return { isLoggedIn: false, isMember: false, isAdmin: false, role: null, duesInOrder: opts.hasDuesRules ? false : undefined };
  }
  return real;
}

export type GuildTab = "overview" | "network" | "work" | "methodologies" | "activity" | "ai";
export type GuildMoreItem = "ovn" | "contribution-map" | "living" | "graph" | "settings";

/** Onglets principaux de la page de guilde, dans l'ordre, pour qui regarde (mêmes règles que la page). */
export function guildMainTabs(v: Pick<GuildViewer, "isMember" | "isAdmin">, opts: { hasMethodologies: boolean; publicDiscussions: boolean }): GuildTab[] {
  // Studio IA juste après Travail pour les membres (audit UX du 28/12).
  const tabs: GuildTab[] = ["overview", "work"];
  if (v.isMember) tabs.push("ai");
  tabs.push("network");
  if (opts.hasMethodologies || v.isAdmin) tabs.push("methodologies");
  if (v.isMember || opts.publicDiscussions) tabs.push("activity");
  return tabs;
}

/** Entrées du menu « Plus » de la page de guilde. */
export function guildMoreItems(v: Pick<GuildViewer, "isMember" | "isAdmin">): GuildMoreItem[] {
  const items: GuildMoreItem[] = ["ovn"];
  if (v.isMember) items.push("contribution-map");
  items.push("living", "graph");
  if (v.isAdmin) items.push("settings");
  return items;
}

/** Onglets qu'un visiteur sans compte ouvre sans se connecter (les autres lui demandent un compte). */
export const GUILD_GUEST_TABS: readonly string[] = ["overview", "work", "methodologies"];

// ─── Quêtes ──────────────────────────────────────────────────────────────────

export interface QuestViewer {
  isLoggedIn: boolean;
  isOwner: boolean;
  isParticipant: boolean;
  isCollaborator: boolean;
  /** canAdministerQuest : créateur, responsables du registre, admins de la plateforme. */
  canAdminister: boolean;
  /** Responsable au sens de my_quest_access (is_admin). */
  isLead: boolean;
  isGuildAdmin: boolean;
  isCompanyAdmin: boolean;
  isGlobalAdmin: boolean;
}

/**
 * Vue Membre d'une quête : un contributeur inscrit au registre, sans rôle d'équipe ni de responsable.
 * Vue Public : un visiteur sans compte.
 */
export function questViewer(mode: PreviewMode | null, real: QuestViewer): QuestViewer {
  if (mode === "membre") {
    return {
      isLoggedIn: true, isOwner: false, isParticipant: true, isCollaborator: false, canAdminister: false,
      isLead: false, isGuildAdmin: false, isCompanyAdmin: false, isGlobalAdmin: false,
    };
  }
  if (mode === "public") {
    return {
      isLoggedIn: false, isOwner: false, isParticipant: false, isCollaborator: false, canAdminister: false,
      isLead: false, isGuildAdmin: false, isCompanyAdmin: false, isGlobalAdmin: false,
    };
  }
  return real;
}

interface QuestAccessLike {
  level: "full" | "teaser" | "none";
  is_admin: boolean;
  pending_request: boolean;
  has_grant: boolean;
  quest_level?: number;
}

/**
 * Ce que my_quest_access dirait d'un contributeur : la quête entière, sans droit de responsable. En vue Public,
 * la réponse vient de la base elle-même (client sans session) : rien n'est simulé.
 */
export function simulateQuestAccess<T extends QuestAccessLike>(access: T | null | undefined, mode: PreviewMode | null): T | null | undefined {
  if (mode !== "membre" || !access) return access;
  return { ...access, level: "full", is_admin: false, pending_request: false, has_grant: false, quest_level: SIMULATED_QUEST_LEVEL };
}

/**
 * Une tâche qu'un contributeur lit, comme can_read_quest_task : les tâches « interne » sont réservées à l'équipe
 * (niveau 4 et plus) ; les autres suivent l'accès à la quête, entier pour un contributeur.
 */
export function contributorCanReadTask(visibility: string | null | undefined): boolean {
  return visibility !== "interne";
}

export type QuestTab = "explore" | "work" | "activity";
export type QuestMoreItem = "living" | "agents" | "ai-chat" | "trust" | "memory" | "fundraising-ai" | "settings" | "cancel" | "delete";

/** Onglets principaux de la page de quête. */
export function questMainTabs(v: Pick<QuestViewer, "isLoggedIn">): QuestTab[] {
  return v.isLoggedIn ? ["explore", "work", "activity"] : ["explore", "activity"];
}

/** Entrées du menu « Plus » de la page de quête. */
export function questMoreItems(
  v: Pick<QuestViewer, "isLoggedIn" | "isParticipant" | "canAdminister">,
  opts: { completed: boolean; cancelled: boolean },
): QuestMoreItem[] {
  const items: QuestMoreItem[] = ["living"];
  if (v.isLoggedIn && v.isParticipant) items.push("agents");
  if (v.isLoggedIn) items.push("ai-chat");
  if (opts.completed) items.push("trust");
  if (v.canAdminister) {
    items.push("memory", "fundraising-ai", "settings");
    if (!opts.cancelled) items.push("cancel");
    items.push("delete");
  }
  return items;
}
