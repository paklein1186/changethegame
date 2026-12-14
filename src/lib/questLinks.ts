/**
 * Entités liées à une quête (lieu concerné, partenaire, financeur, mécène), lues par `quest_entity_links()` avec les
 * droits de la personne. Un lien vers une fiche sans gestionnaire (organisation ajoutée par un réseau, guilde importée
 * par un agent) se lit « non confirmé » (décision de PA, 2026-12-14) : la base le montre à qui lit la quête, et le
 * premier gestionnaire qui revendique la fiche l'accepte ou le refuse (decide_guild_link). Ici, l'affichage seulement.
 */
import type { QuestLinkRole } from "./questRegister";

export type QuestLinkState = "validated" | "unconfirmed" | "pending" | "suspended" | "ended";

export interface QuestEntityLink {
  link_id: string;
  quest_id: string;
  /** Vide quand la personne ne lit pas la quête (un gestionnaire nommé par une quête cachée). */
  quest_title: string | null;
  entity_type: "GUILD" | "COMPANY";
  entity_id: string;
  name: string;
  logo_url: string | null;
  link_type: QuestLinkRole;
  state: QuestLinkState;
  requested_by: "guild" | "entity";
  created_at: string;
}

/** Ce qu'une page publique montre : les liens validés, puis ceux que la structure n'a pas encore pu confirmer. */
export function publicQuestLinks<L extends Pick<QuestEntityLink, "state" | "name">>(links: L[]): L[] {
  const rank = (l: L) => (l.state === "validated" ? 0 : 1);
  return links
    .filter((l) => l.state === "validated" || l.state === "unconfirmed")
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, "fr"));
}

export type QuestLinkDecision = "accept" | "remove";

/**
 * Ce que les gestionnaires de l'entité nommée peuvent faire d'un lien (mêmes règles que decide_guild_link) : accepter
 * ou refuser ce que la quête a proposé, retirer un lien validé. Un lien « non confirmé » n'a pas encore de
 * gestionnaire : il n'est décidable qu'une fois la fiche revendiquée, quand la base le lit « pending ».
 */
export function entitySideActions(link: Pick<QuestEntityLink, "state" | "requested_by">): QuestLinkDecision[] {
  if (link.state === "pending") return link.requested_by === "guild" ? ["accept", "remove"] : ["remove"];
  if (link.state === "validated") return ["remove"];
  return [];
}

/** Le mot du bouton : refuser une proposition de la quête, annuler sa propre demande, retirer un lien validé. */
export function entitySideActionLabel(link: Pick<QuestEntityLink, "state" | "requested_by">, action: QuestLinkDecision): "accept" | "decline" | "withdraw" | "remove" {
  if (action === "accept") return "accept";
  if (link.state === "pending") return link.requested_by === "guild" ? "decline" : "withdraw";
  return "remove";
}

export const questEntityPath = (type: QuestEntityLink["entity_type"], id: string): string =>
  (type === "GUILD" ? "/guilds/" : "/companies/") + id;
