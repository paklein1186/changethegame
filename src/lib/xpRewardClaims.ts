/**
 * Gains d'XP et de crédits déclenchés depuis un écran (supabase/migrations/20270119130000_xp_credit_grants_caller.sql).
 *
 * L'écran ne donne jamais de montant ni de bénéficiaire : il nomme le fait (un genre et l'identifiant de la ligne qu'il
 * vient d'écrire) et la base, dans claim_xp_reward, lit la personne connectée, vérifie le fait, fixe le montant (barème
 * xp_reward_scale, crédits lus sur la quête ou la tâche) et ne paie qu'une fois. Sans dépendance au navigateur, pour
 * que le connecteur MCP (supabase/functions/mcp, généré) le partage avec les écrans.
 */
export const XP_REWARD_KINDS = [
  "quest_created",
  "proposal_submitted",
  "governance_vote",
  "territory_memory",
  "territory_chat_knowledge",
  "excerpt_created",
  "excerpt_upvote",
  "subtask_completed",
  "quest_completed",
] as const;

export type XpRewardKind = (typeof XP_REWARD_KINDS)[number];

/** Une ligne versée : à qui, sous quel type, combien d'XP ou de crédits. */
export interface XpRewardLine { user_id: string; type: string; xp: number; credits: number }

/** Ce que rend claim_xp_reward : seulement ce qui vient d'être versé ; xp et credits sont la part de l'appelant. */
export interface XpRewardClaim { kind: string; lines: XpRewardLine[]; xp: number; credits: number }

// Le connecteur MCP est construit par esbuild, qui efface les annotations : chaque paramètre garde une valeur par défaut typée.
const ANY = (): any => JSON.parse("null");

/** Les seuls arguments de claim_xp_reward : un genre et un identifiant, jamais un montant. */
export function claimXpRewardArgs(kind: XpRewardKind = ANY(), entityId: string = ANY()): { p_kind: string; p_entity_id: string } {
  return { p_kind: kind, p_entity_id: entityId };
}

/** Relit la réponse de la base, quelle qu'elle soit (vide si l'appel a échoué). */
export function readXpRewardClaim(data: unknown = ANY()): XpRewardClaim {
  const raw = Object(data ?? {});
  const lines: XpRewardLine[] = [];
  for (const l of Array.isArray(raw.lines) ? raw.lines : []) {
    const line = Object(l);
    lines.push({ user_id: String(line.user_id ?? ""), type: String(line.type ?? ""), xp: Number(line.xp) || 0, credits: Number(line.credits) || 0 });
  }
  return { kind: String(raw.kind ?? ""), lines, xp: Number(raw.xp) || 0, credits: Number(raw.credits) || 0 };
}

/** Les lignes d'XP à annoncer : toutes (true), aucune (false) ou celles des types donnés. */
export function xpLinesToAnnounce(claim: XpRewardClaim = ANY(), announce: boolean | string[] = ANY()): XpRewardLine[] {
  const out: XpRewardLine[] = [];
  if (!announce) return out;
  for (const line of claim.lines) {
    if (line.xp <= 0) continue;
    if (announce === true || (Array.isArray(announce) && announce.includes(line.type))) out.push(line);
  }
  return out;
}

/** Nombre de personnes payées en crédits par une réponse. */
export function creditedPeople(claim: XpRewardClaim = ANY()): number {
  const people = new Set<string>();
  for (const line of claim.lines) if (line.credits > 0) people.add(line.user_id);
  return people.size;
}
