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

/** Des crédits dus que le séquestre de la quête n'a pas couverts : à qui, sous quel type, combien. */
export interface XpRewardUnpaid { user_id: string; type: string; credits: number }

/**
 * Ce que rend claim_xp_reward : lines ne contient que ce qui vient d'être versé ; xp et credits sont la part de
 * l'appelant ; unpaid les crédits que le séquestre de la quête (escrow_credits) n'a pas couverts, unpaidCredits leur
 * total (décision de PA du 2026-12-15 : les crédits d'une tâche ou d'une clôture se prennent sur le séquestre).
 */
export interface XpRewardClaim {
  kind: string; lines: XpRewardLine[]; xp: number; credits: number;
  unpaid: XpRewardUnpaid[]; unpaidCredits: number;
}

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
  const unpaid: XpRewardUnpaid[] = [];
  for (const u of Array.isArray(raw.unpaid) ? raw.unpaid : []) {
    const item = Object(u);
    const credits = Number(item.credits) || 0;
    if (credits > 0) unpaid.push({ user_id: String(item.user_id ?? ""), type: String(item.type ?? ""), credits });
  }
  return {
    kind: String(raw.kind ?? ""), lines, xp: Number(raw.xp) || 0, credits: Number(raw.credits) || 0,
    unpaid, unpaidCredits: unpaid.reduce((sum, u) => sum + u.credits, 0),
  };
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

/**
 * Ce que le séquestre n'a pas couvert, sur une ou plusieurs réponses (les tâches validées puis la clôture) : le total
 * des crédits non versés et le nombre de personnes concernées, pour que l'écran le dise.
 */
export function unpaidCredits(claims: (XpRewardClaim | null | undefined)[] = ANY()): { credits: number; people: number } {
  const people = new Set<string>();
  let credits = 0;
  for (const claim of claims ?? []) {
    for (const u of claim?.unpaid ?? []) {
      credits += u.credits;
      people.add(u.user_id);
    }
  }
  return { credits, people: people.size };
}
