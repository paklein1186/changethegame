/**
 * Besoins des quêtes pour le MCP : chercher un besoin ouvert, y proposer son aide, lire une réponse, la décider.
 * Esbuild efface les annotations en générant la fonction mcp : les paramètres gardent une valeur par défaut (ANY()).
 */
export const SITE = "https://changethegame.xyz";
const ANY = (): any => JSON.parse("null");
const rows = (x = ANY()) => Array.from(Object(Array.isArray(x) ? x : []), (r) => Object(r));
const short = (text = ANY(), max = 280) => {
  const s = String(text ?? "").replace(/\s+/g, " ").trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
};

export const needUrl = (questId = "", needId = "") => `${SITE}/quests/${questId}?tab=explore#need-${needId}`;
export const needOfferUrl = (needId = "") => `${SITE}/explore?tab=needs&scope=all&offer=${needId}`;
export const needResponseUrl = (proposalId = "") => `${SITE}/apports/${proposalId}`;

/** Les besoins ouverts d'Explorer (explore_needs), lisibles par la personne : ceux qu'elle porte déjà sont signalés. */
export function needsFound(list = ANY()) {
  return rows(list).map((n) => ({
    need_id: String(n.need_id),
    title: String(n.title ?? ""),
    description: short(n.description),
    category: n.category ?? null,
    quest: { id: String(n.quest_id), title: String(n.quest_title ?? "") },
    guild: n.guild_id ? String(n.guild_name ?? "") : null,
    territories: Array.from(Object(n.territory_names ?? []), (t) => String(t)),
    // Compétence de la personne (ou de sa guilde) qui rapproche ce besoin d'elle : une piste, pas un fait.
    matches_skill: n.match_label ? String(n.match_label) : null,
    is_my_quest: n.is_mine === true,
    i_already_answered: n.my_proposal_pending === true,
    url: needUrl(String(n.quest_id), String(n.need_id)),
  }));
}

/** Les trois formes de réponse de l'écran « Proposer mon aide » : gratuite, en crédits, en euros. */
export function proposalTerms(terms = "free", amount = 0) {
  const value = Math.max(0, Number(amount) || 0);
  if (terms === "credits") return { p_currency: "CREDITS", p_requested_credits: value, p_requested_fiat: 0 };
  if (terms === "euros") return { p_currency: "FIAT", p_requested_credits: 0, p_requested_fiat: value };
  return { p_currency: "CREDITS", p_requested_credits: 0, p_requested_fiat: 0 };
}

/** Une réponse à un besoin, telle que need_response_detail la rend à la personne. */
export function needResponseSummary(detail = ANY()) {
  const d = Object(detail ?? {});
  const p = Object(d.proposal ?? {});
  const n = d.need ? Object(d.need) : null;
  const q = Object(d.quest ?? {});
  return {
    proposal_id: String(p.id ?? ""),
    title: String(p.title ?? ""),
    message: p.description ?? null,
    status: String(p.status ?? ""),
    asks: {
      credits: Number(p.requested_credits ?? 0),
      euros: Number(p.requested_fiat ?? 0),
    },
    delivered: !!p.delivered_at,
    need: n ? { id: String(n.id), title: String(n.title ?? ""), status: n.status ?? null, discovery_call_required: n.requires_discovery_call === true } : null,
    quest: { id: String(q.id ?? ""), title: String(q.title ?? ""), closed: q.closed === true },
    carried_by: d.porteuse ? String(Object(d.porteuse).name ?? "") : null,
    responders: rows(d.responders).map((r) => ({ name: r.name ?? null, role: r.role ?? null, status: r.status ?? null })),
    my_role: d.role ?? null,
    i_can_decide: d.can_decide === true,
    url: needResponseUrl(String(p.id ?? "")),
  };
}

/** Le mot que la personne tape elle-même pour confirmer une décision, en capitales. */
export const DECISION_WORDS = { accept: "ACCEPT", reject: "DECLINE" };

/** Vrai seulement pour le mot de la décision choisie, en capitales : « oui », « accept » ou le mot de l'autre décision ne suffisent pas. */
export function isDecisionConfirmed(decision = "accept", text = ANY()) {
  const word = decision === "reject" ? DECISION_WORDS.reject : DECISION_WORDS.accept;
  return String(text ?? "").trim() === word;
}

/**
 * Ce que la décision fera, montré avant que la personne tape le mot, ou pourquoi elle n'est pas possible.
 * La base décide (decide_quest_proposal) : ceci ne fait que prévenir des refus connus.
 */
export function decisionPreview(detail = ANY(), decision = "accept") {
  const s = needResponseSummary(detail);
  const blocked = !s.i_can_decide
    ? "The user cannot decide this response: only the quest's leads decide, never on a response they carry themselves."
    : s.status.toUpperCase() !== "PENDING"
      ? `This response is already ${s.status.toLowerCase()}.`
      : s.quest.closed ? "The quest is closed." : null;
  const effects = decision === "reject"
    ? ["The response is marked not retained; its responders are notified."]
    : [
      s.asks.credits > 0 ? `${s.asks.credits} credits are paid now from the quest's escrow to the responders (refused if the escrow holds less).` : "No credits are paid.",
      s.asks.euros > 0 ? `${s.asks.euros} € are to be settled separately with the responders: nothing is paid by the platform.` : null,
      "The responders become contributors of the quest and are notified.",
      "A task for this response is added to the quest's Work tab, assigned to them.",
    ].filter(Boolean);
  return { ...s, decision, blocked, effects, confirmation_word: decision === "reject" ? DECISION_WORDS.reject : DECISION_WORDS.accept };
}

/** Les réponses que la personne a envoyées et qui ont changé depuis `since` (acceptées, refusées, réalisées). */
export function needResponseNews(list = ANY(), since = "") {
  return rows(list)
    .filter((p) => p.need_id && String(p.updated_at ?? "") >= since && String(p.status ?? "").toUpperCase() !== "PENDING")
    .sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)))
    .map((p) => ({
      response: String(p.title ?? ""),
      status: String(p.status ?? "").toLowerCase(),
      delivered: !!p.delivered_at,
      changed_at: String(p.updated_at),
      url: needResponseUrl(String(p.id)),
    }));
}

/** Depuis quand chercher les nouveautés : la date donnée si elle est valable et dans les 90 jours, sinon il y a 7 jours. */
export function newsSince(since = ANY(), now = Date.now()) {
  const t = since ? Date.parse(String(since)) : NaN;
  const floor = now - 90 * 86400000;
  const value = Number.isFinite(t) && t <= now ? Math.max(t, floor) : now - 7 * 86400000;
  return new Date(value).toISOString();
}
