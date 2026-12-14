/**
 * Ce que devient une quête proposée à une guilde (propose_guild_quest). Un admin de la guilde n'attend pas de seconde
 * validation de sa propre guilde (décision de PA, 2026-12-15) : la quête est créée tout de suite et la proposition
 * revient activée, avec l'id de la quête. Pour les autres, elle attend la coordination. propose_guild_quest rend
 * l'id de la proposition, que son auteur relit ici. Pas d'import du client du navigateur : le client est passé
 * (le MCP empaquette aussi ce module).
 */

export interface GuildQuestProposalOutcome {
  /** pending : la coordination décide ; accepted : la quête existe (questId). */
  status: string;
  questId: string | null;
}

// esbuild efface les annotations de type en empaquetant le MCP : les valeurs par défaut gardent les paramètres typés.
const ANY = (): any => JSON.parse("null");

/** Lit l'issue d'une proposition dans la ligne renvoyée par la base. */
export function proposalOutcome(row: unknown = ANY()): GuildQuestProposalOutcome {
  const r = Object(row ?? {});
  const status = typeof r.status === "string" ? r.status : "pending";
  return { status, questId: status === "accepted" && r.quest_id ? String(r.quest_id) : null };
}

/** Relit la proposition (lisible par son auteur) : a-t-elle déjà donné une quête ? */
export async function readGuildQuestProposal(client: any = ANY(), proposalId: string = ""): Promise<GuildQuestProposalOutcome> {
  if (!proposalId) return { status: "pending", questId: null };
  const { data } = await client.from("guild_quest_proposals").select("status, quest_id").eq("id", proposalId).maybeSingle();
  return proposalOutcome(data);
}
