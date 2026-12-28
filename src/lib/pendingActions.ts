/**
 * « À traiter » sur la home : une ligne par type de demande et par contexte, lue par `home_pending_actions()`
 * (une seule requête, avec les droits de la personne). Ici seulement le lien et l'ordre d'affichage, pour que chaque
 * ligne mène à l'écran où l'on répond.
 */
import { suggestionsHref } from "./entityEditSuggestions";

export type PendingKind =
  | "booking"
  | "integration_draft"
  | "role_request"
  | "guild_application"
  | "affiliation"
  | "link_entity"
  | "link_guild"
  | "link_quest"
  | "claim"
  | "free_seat"
  | "skill_to_confirm"
  | "quest_proposal"
  | "assistant_proposal"
  | "need_suggestion"
  | "entity_edit"
  | "territory_steward"
  | "territory_steward_invitation"
  | "need_response"
  | "need_response_invitation"
  | "quest_escrow_remainder"
  | "quest_cohost"
  | "quest_return"
  | "need_handler";

export interface PendingAction {
  kind: PendingKind;
  context_type: string;
  context_id: string | null;
  context_name: string | null;
  total: number;
  first_id: string;
}

/** Ce qui fait attendre quelqu'un d'autre passe avant ce qui n'attend que soi. */
export const PENDING_ORDER: PendingKind[] = [
  "booking",
  "guild_application",
  "quest_proposal",
  "need_response",
  "quest_escrow_remainder",
  "entity_edit",
  "territory_steward",
  "territory_steward_invitation",
  "need_response_invitation",
  "need_handler",
  "quest_cohost",
  "quest_return",
  "role_request",
  "affiliation",
  "claim",
  "link_entity",
  "link_guild",
  "link_quest",
  "free_seat",
  "integration_draft",
  "assistant_proposal",
  "need_suggestion",
  "skill_to_confirm",
];

// Le connecteur MCP réutilise ce lien : esbuild efface les annotations, le paramètre garde une valeur par défaut typée.
const ANY = (): any => JSON.parse("null");

export function pendingHref(a: PendingAction = ANY()): string {
  const id = a.context_id ?? "";
  switch (a.kind) {
    case "booking":
      return a.total === 1 ? `/bookings/${a.first_id}` : "/work?tab=bookings";
    case "integration_draft":
      // Plusieurs dossiers : la liste de /integrer, où sont aussi ceux mis en attente.
      return a.total === 1 ? `/integrer/${a.first_id}` : "/integrer#mes-dossiers";
    case "role_request":
      return `/guilds/${id}/settings?tab=roles`;
    case "guild_application":
      return `/guilds/${id}/settings?tab=applications`;
    case "affiliation":
    case "free_seat":
      return `/rejoindre/${id}`;
    case "link_entity":
      if (a.context_type === "COMPANY") return `/companies/${id}/settings?tab=partnerships`;
      if (a.context_type === "TERRITORY") return `/territories/${id}`;
      return `/guilds/${id}/settings?tab=partnerships`;
    case "link_guild":
      return `/guilds/${id}/settings?tab=partnerships`;
    case "link_quest":
      return `/quests/${id}/settings?tab=register`;
    case "claim":
      return `/guilds/${id}`;
    case "skill_to_confirm":
      return `/users/${id}`;
    case "quest_proposal":
      return `/guilds/${id}/settings?tab=quest-proposals`;
    case "assistant_proposal":
    case "need_suggestion":
      // Les besoins supposés se valident en tête de Mon espace › Assistant (audit UX du 28/12).
      return "/work?tab=assistant";
    case "entity_edit":
      // Le panneau des suggestions, en haut de la fiche, pour ses responsables.
      return suggestionsHref(a.context_type, id);
    case "territory_steward":
      // L'onglet d'administration du territoire montre les demandes en attente, sur tous les écrans.
      return `/territories/${id}?tab=admin`;
    case "territory_steward_invitation":
      // La personne invitée répond en haut de la page du territoire, sur tous les onglets.
      return `/territories/${id}`;
    case "need_response":
      // Une réponse : sa fiche, où l'on accepte ou refuse ; plusieurs dans la même quête : ses contributions.
      return a.total === 1 ? `/apports/${a.first_id}` : `/quests/${id}?tab=explore`;
    case "quest_cohost":
      // L'onglet Quêtes de la structure, où ses admins acceptent ou refusent (PendingAffiliationRequests).
      return a.context_type === "COMPANY" ? `/companies/${id}?tab=quests` : `/guilds/${id}?tab=quests`;
    case "need_response_invitation":
      // La fiche de l'apport, où la personne invitée accepte ou refuse (la plus récente s'il y en a plusieurs).
      return `/apports/${a.first_id}`;
    case "quest_return":
      // Les retours des reprises, sur la page de la quête d'origine (QuestReturns).
      return `/quests/${id}#retours`;
    case "need_handler":
      // Le besoin, sur la page de la quête : la personne sollicitée accepte ou refuse sous lui (NeedHandlerLine).
      return `/quests/${id}#need-${a.first_id}`;
    case "quest_escrow_remainder":
      // Le cadre « Reste du séquestre », en haut de la page de la quête close.
      return `/quests/${id}#escrow-remainder`;
  }
}

/** Trie et écarte les types inconnus (une base plus récente que l'écran ne doit rien casser). */
export function sortPending(rows: PendingAction[]): PendingAction[] {
  return rows
    .filter((r) => PENDING_ORDER.includes(r.kind) && r.total > 0)
    .sort((a, b) => PENDING_ORDER.indexOf(a.kind) - PENDING_ORDER.indexOf(b.kind) || (a.context_name ?? "").localeCompare(b.context_name ?? ""));
}
