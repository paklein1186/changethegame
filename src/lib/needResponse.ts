import { announce } from "@/lib/notifyRpc";

/**
 * Boucle du besoin (décisions de PA du 2026-12-15, supabase/migrations/20270119200000_quest_need_loop.sql).
 *
 * Répondre au besoin d'une quête se fait sur une fiche d'apport (une ligne de `quest_proposals` liée au besoin) :
 * proposer → se parler → accepter → réaliser → reconnaître. La personne qui répond (la porteuse) peut inviter des
 * co-répondants ; chacun accepte ou refuse, personne n'est engagé sans son accord. Une répartition en pourcentages se
 * déclare (total 100) sans rien verser. La base décide de tout ; ici, l'affichage et les mêmes règles en clair pour
 * expliquer à l'écran pourquoi une acceptation attend.
 */

/** Quêtes qui reçoivent encore de l'aide, et que le moteur rapproche (même liste que OPEN_QUEST d'opportunity-engine). */
export const QUEST_STATUSES_OPEN_TO_HELP = ["OPEN", "OPEN_FOR_PROPOSALS", "ACTIVE", "IN_PROGRESS"] as const;

export function questOpenToHelp(status: string | null | undefined): boolean {
  return (QUEST_STATUSES_OPEN_TO_HELP as readonly string[]).includes(String(status ?? "").toUpperCase());
}

export type NeedResponseRole = "porteuse" | "co" | "invited" | "manager";
export type ResponderStatus = "invited" | "accepted" | "declined" | "withdrawn" | "expired";

export interface NeedResponder {
  id: string;
  user_id: string;
  name: string | null;
  avatar_url: string | null;
  role: "porteuse" | "co";
  status: ResponderStatus;
  share_pct: number | null;
  responded_at: string | null;
}

export interface NeedResponseDetail {
  role: NeedResponseRole;
  can_decide: boolean;
  can_manage: boolean;
  proposal: {
    id: string; title: string; description: string | null; status: string;
    requested_currency: string | null; requested_credits: number | null; requested_fiat: number | null;
    created_at: string; updated_at: string; delivered_at: string | null; recognized_at: string | null;
  };
  need: {
    id: string; title: string; description: string | null; status: string | null;
    requires_discovery_call: boolean; response_channel: "conversation" | "room"; response_room_id: string | null;
    created_by: string; met_at: string | null; met_proposal_id: string | null;
  } | null;
  quest: { id: string; title: string; status: string | null; closed: boolean };
  porteuse: { user_id: string; name: string | null; avatar_url: string | null } | null;
  responders: NeedResponder[];
  my_responder_id: string | null;
  call: { url: string; scheduled_at: string } | null;
  conversation_id: string | null;
}

export const needResponseHref = (proposalId: string) => `/apports/${proposalId}`;

/** Le formulaire de réponse d'Explorer, ouvert sur un besoin (« Je peux aider », Pi, liens partagés). */
export const needOfferHref = (needId: string) => `/explore?tab=needs&scope=all&offer=${needId}`;

/** Étapes du cycle, dans l'ordre. */
export const NEED_RESPONSE_STEPS = ["proposed", "talking", "accepted", "delivered", "recognized"] as const;
export type NeedResponseStep = (typeof NEED_RESPONSE_STEPS)[number] | "rejected" | "withdrawn";

/** Où en est la réponse : la dernière étape atteinte (une réponse refusée ou retirée sort du cycle). */
export function needResponseStep(d: Pick<NeedResponseDetail, "proposal" | "call" | "conversation_id">): NeedResponseStep {
  const status = String(d.proposal.status ?? "").toUpperCase();
  if (status === "REJECTED") return "rejected";
  if (status === "WITHDRAWN") return "withdrawn";
  if (status === "ACCEPTED") {
    if (d.proposal.recognized_at) return "recognized";
    if (d.proposal.delivered_at) return "delivered";
    return "accepted";
  }
  return d.call || d.conversation_id ? "talking" : "proposed";
}

/** Les personnes qui comptent dans une répartition : la porteuse et les co-répondants invités ou engagés. */
export function activeResponders(responders: NeedResponder[]): NeedResponder[] {
  return responders.filter((r) => r.status === "invited" || r.status === "accepted");
}

/** Parts égales, arrondies au centième, qui font exactement 100 (le reste va à la première personne). */
export function evenShares(userIds: string[]): Record<string, number> {
  if (!userIds.length) return {};
  const base = Math.floor(10000 / userIds.length) / 100;
  const out: Record<string, number> = {};
  userIds.forEach((id) => { out[id] = base; });
  out[userIds[0]] = Math.round((100 - base * (userIds.length - 1)) * 100) / 100;
  return out;
}

export function sharesTotal(shares: Record<string, number | string | null | undefined>): number {
  return Math.round(Object.values(shares).reduce<number>((sum, v) => sum + (Number(v) || 0), 0) * 100) / 100;
}

/**
 * Une répartition est-elle acceptable par la base (set_need_response_shares) ? Une part pour chacun, entre 0 et 100,
 * total 100. Renvoie la clé de texte (sous needResponse.errors) du problème, ou null.
 */
export function sharesProblem(shares: Record<string, number | string | null | undefined>, userIds: string[]): string | null {
  for (const id of userIds) {
    const raw = shares[id];
    const v = Number(raw);
    if (raw === "" || raw === null || raw === undefined || !Number.isFinite(v)) return "sharesIncomplete";
    if (v < 0 || v > 100) return "sharesInvalid";
  }
  if (Object.keys(shares).some((id) => !userIds.includes(id))) return "sharesInvalid";
  return sharesTotal(shares) === 100 ? null : "sharesTotal";
}

/**
 * Ce qui empêche encore d'accepter (même règle que quest_proposal_accept_gate) : invitations sans réponse, répartition
 * déclarée qui ne fait pas 100 entre les personnes engagées, échange découverte exigé pas encore passé.
 */
export function acceptBlockers(d: Pick<NeedResponseDetail, "responders" | "need" | "call">, now: Date = new Date()): string[] {
  const out: string[] = [];
  if (d.responders.some((r) => r.role === "co" && r.status === "invited")) out.push("invitationsPending");
  const declared = d.responders.some((r) => r.share_pct !== null && r.share_pct !== undefined);
  if (declared) {
    const engaged = d.responders.filter((r) => r.status === "accepted");
    const total = Math.round(engaged.reduce((s, r) => s + Number(r.share_pct ?? NaN), 0) * 100) / 100;
    if (engaged.some((r) => r.share_pct === null || r.share_pct === undefined) || total !== 100) out.push("sharesIncomplete");
  }
  if (d.need?.requires_discovery_call && !(d.call && new Date(d.call.scheduled_at).getTime() <= now.getTime())) {
    out.push("discoveryCallRequired");
  }
  return out;
}

const KNOWN_ERRORS: [string, string][] = [
  ["need_response.invitations_pending", "invitationsPending"],
  ["need_response.shares_incomplete", "sharesIncomplete"],
  ["need_response.shares_total", "sharesTotal"],
  ["need_response.shares_invalid", "sharesInvalid"],
  ["need_response.discovery_call_required", "discoveryCallRequired"],
  ["need_response.hidden_quest", "hiddenQuest"],
  ["need_response.declined", "alreadyDeclined"],
  ["need_response.too_many", "tooMany"],
  ["need_response.invalid_person", "invalidPerson"],
  ["need_response.closed", "closed"],
  ["need_response.already_answered", "alreadyAnswered"],
  ["need_response.call_date_invalid", "callDateInvalid"],
  ["need_response.not_accepted", "notAccepted"],
  ["need_response.not_party", "notParty"],
  ["need_response.porteuse_only", "porteuseOnly"],
  ["need_response.managers_only", "managersOnly"],
  ["quest_need.managers_only", "managersOnly"],
  ["quest_need.room_not_in_quest", "roomNotInQuest"],
  ["quest_escrow.credits_insufficient", "escrowInsufficient"],
  ["quest_proposal.self_accept", "selfAccept"],
];

/** Clé de texte (sous needResponse.errors) d'un refus connu de la base, ou null pour montrer le message tel quel. */
export function needResponseErrorKey(message: string | null | undefined): string | null {
  const text = message ?? "";
  return KNOWN_ERRORS.find(([code]) => text.includes(code))?.[1] ?? null;
}

// Notifications : la base relit la ligne, vérifie l'appelant et choisit les destinataires (clés notif.*).
/** Une invitation qu'on vient d'envoyer à un co-répondant. */
export const notifyNeedResponseInvitation = (responderId: string) =>
  announce("notify_need_response_invitation", { p_responder_id: responderId });
/** Une réponse qu'on vient d'accepter ou de refuser : ses co-répondants engagés. */
export const notifyNeedResponseDecided = (proposalId: string) =>
  announce("notify_need_response_decided", { p_proposal_id: proposalId });
/** Une visio d'échange découverte qu'on vient de programmer. */
export const notifyNeedCallScheduled = (proposalId: string) =>
  announce("notify_need_call_scheduled", { p_proposal_id: proposalId });
/** Un besoin qu'on vient de marquer pourvu : les personnes engagées dans ses réponses acceptées. */
export const notifyQuestNeedMet = (needId: string) => announce("notify_quest_need_met", { p_need_id: needId });
