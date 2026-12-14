/**
 * Besoins remontés par les entretiens d'un lieu (troistiers.space, décision de PA du 2026-12-14). Space2 appelle
 * `propose_lieu_needs` avec le jeton de la personne : chaque besoin devient une proposition de son assistant au
 * niveau de la guilde du lieu (quest_id vide), avec une quête suggérée (`payload.suggested_quest_id`). Un besoin vit
 * dans une quête, jamais seul : la personne choisit la quête dans Mon espace › Mon assistant, puis publie par
 * `applyProposal`, la même écriture que les autres propositions. Contrat : docs/besoins-lieux-space2.md.
 */
import { applyProposal, type AssistantProposal } from "@/lib/assistantProposals";

export type LieuNeedProposal = AssistantProposal & { guild_id: string; payload: AssistantProposal["payload"] & { suggested_quest_id?: string } };

/** Un besoin à ranger dans une quête du lieu : en attente, sur une guilde, sans quête. */
export function isLieuNeedProposal(p: Pick<AssistantProposal, "kind" | "quest_id" | "status"> & { guild_id?: string | null }): boolean {
  return p.kind === "besoin" && !p.quest_id && !!p.guild_id && p.status === "pending";
}

/** Les besoins à ranger, par lieu, dans l'ordre où ils arrivent (le plus récent d'abord, comme la liste reçue). */
export function groupByGuild<T extends { guild_id?: string | null }>(rows: T[]): Array<[string, T[]]> {
  const out = new Map<string, T[]>();
  for (const r of rows) {
    if (!r.guild_id) continue;
    const list = out.get(r.guild_id) ?? [];
    list.push(r);
    out.set(r.guild_id, list);
  }
  return [...out.entries()];
}

/** La quête présélectionnée : la suggestion si la personne peut encore y écrire, sinon la seule quête possible. */
export function initialQuest(p: { payload: { suggested_quest_id?: string } }, quests: Array<{ id: string }>): string {
  const suggested = p.payload.suggested_quest_id;
  if (suggested && quests.some((q) => q.id === suggested)) return suggested;
  return quests.length === 1 ? quests[0].id : "";
}

/** Publie le besoin dans la quête choisie, avec les droits de la personne, et marque la proposition publiée. */
export async function publishLieuNeed(client: any, userId: string, p: AssistantProposal, questId: string): Promise<string> {
  if (!questId) throw new Error("quest required");
  return applyProposal(client, userId, { ...p, quest_id: questId });
}
