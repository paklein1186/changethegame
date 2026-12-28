/**
 * Lot 3 du connecteur : « ce qui m'attend » et « qui pourrait aider ? ». Ce module met en forme ce que la base a
 * déjà décidé (home_pending_actions, my_journeys, my_active_quests, get_opportunities, tous avec les droits de la
 * personne) : il ne filtre jamais à la place de la base, il ajoute seulement les liens et l'ordre.
 *
 * esbuild efface les annotations au regroupement : chaque paramètre a une valeur par défaut typée (ANY()).
 */
import { pendingHref, PENDING_ORDER } from "../pendingActions";
import { isRequired, JOURNEY_KINDS, stepHref } from "../journeys";

export const SITE = "https://changethegame.xyz";
const ANY = (): any => JSON.parse("null");
const rows = (x = ANY()) => Array.from(Object(Array.isArray(x) ? x : []), (r) => Object(r));

/** Ce que chaque type de demande attend de la personne, pour que l'assistant le dise en clair. */
export const PENDING_LABELS: Record<string, string> = {
  booking: "service requests to accept or decline",
  guild_application: "applications to a guild to decide",
  quest_proposal: "quests proposed to a guild to activate or decline",
  need_response: "responses to a quest's needs, to accept or decline",
  quest_escrow_remainder: "credits left in the escrow of a closed quest, to distribute to contributors or return before the deadline",
  entity_edit: "changes suggested to a page the user manages, to accept or decline",
  territory_steward: "requests to become a steward of a territory the user stewards, to accept or decline",
  territory_steward_invitation: "invitations to join the stewards of a territory, for the user to accept or decline",
  need_response_invitation: "invitations to answer a quest's need together, for the user to accept or decline",
  need_handler: "quest needs the user (or a guild they administer) is asked to take charge of, to accept or decline",
  quest_cohost: "quests offering an organisation the user manages to co-host them, to accept or decline",
  quest_return: "learnings and task changes sent by an adaptation of a quest the user leads, to accept or decline",
  role_request: "badge requests to decide",
  affiliation: "affiliations to an entity to confirm",
  claim: "claims of an imported page to decide",
  link_entity: "link requests from organisations or places",
  link_guild: "link requests from guilds",
  link_quest: "link requests on a quest",
  free_seat: "free seats to assign",
  integration_draft: "integration drafts to review and validate",
  assistant_proposal: "items the assistant proposed, to publish or dismiss",
  need_suggestion: "needs the assistant assumed in quests the user leads, to add or dismiss",
  skill_to_confirm: "skills the engine inferred, to confirm or remove",
};

// Même ordre que la home (sortPending), réécrit ici parce que le regroupement efface les types des rappels.
const order = Array.from(PENDING_ORDER, (k) => String(k));

export function awaitingDecisions(pending = ANY()) {
  return rows(pending)
    .map((r) => ({ ...r, total: Number(r.total ?? 0) }))
    .filter((r) => order.includes(r.kind) && r.total > 0)
    .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || String(a.context_name ?? "").localeCompare(String(b.context_name ?? "")))
    .map((a) => ({
    kind: a.kind,
    what: Object(PENDING_LABELS)[a.kind] ?? a.kind,
    about: a.context_name ?? null,
    count: a.total,
    url: SITE + pendingHref(a),
  }));
}

export function awaitingJourneySteps(journeys = ANY(), userId = "") {
  // Même tri que la home (sortJourneys, nextStep, progress) : parcours connus et inachevés, les plus récents d'abord.
  const kinds = Array.from(JOURNEY_KINDS, (k) => String(k));
  const list = rows(journeys)
    .filter((j) => kinds.includes(j.journey))
    .map((j) => ({ j, steps: rows(j.steps) }))
    // Une étape facultative (besoins sans quête, invitations sans personne à inviter) ou passée par la personne ne
    // laisse pas un parcours en cours.
    .map((x) => ({ ...x, required: x.steps.filter((s) => isRequired(x.j, s)) }))
    .filter((x) => x.required.some((s) => !s.done))
    .sort((a, b) => String(b.j.started_at ?? "").localeCompare(String(a.j.started_at ?? "")));
  const out = [];
  for (const { j, steps, required } of list) {
    const step = required.find((s) => !s.done);
    if (!step) continue;
    const href = stepHref({ ...j, steps }, step, userId);
    out.push({
      journey: j.journey,
      about: j.context_name ?? null,
      next_step: step.key,
      progress: `${required.filter((s) => s.done).length}/${required.length}`,
      // Une étape sans lien attend quelqu'un d'autre : rien à faire, sinon patienter.
      url: href ? SITE + href : null,
      waiting_for_someone_else: !href,
    });
  }
  return out;
}

export function awaitingQuestTasks(quests = ANY()) {
  return rows(quests)
    .filter((q) => Number(q.my_open_tasks ?? 0) > 0)
    .sort((a, b) => String(a.next_task_due ?? "9999").localeCompare(String(b.next_task_due ?? "9999")))
    .map((q) => ({
      quest: q.title,
      my_open_tasks: Number(q.my_open_tasks),
      next_task: q.next_task_title ?? null,
      next_task_due: q.next_task_due ?? null,
      url: `${SITE}/quests/${q.quest_id}?tab=work`,
    }));
}

export function awaitingBookings(bookings = ANY(), titles = ANY(), userId = "") {
  const names = Object(titles ?? {});
  return rows(bookings).map((b) => ({
    service: names[b.service_id] ?? null,
    starts_at: b.start_date_time ?? b.requested_date_time ?? null,
    my_side: b.provider_user_id === userId ? "provider" : "requester",
    call_url: b.call_url ?? null,
    url: `${SITE}/bookings/${b.id}`,
  }));
}

const HELPER_PATH: Record<string, string> = { profile: "/users/", guild: "/guilds/", company: "/companies/" };

/**
 * Qui pourrait aider sur les besoins des quêtes que la personne porte : les lignes `help_for_you` de
 * get_opportunities, groupées par quête puis par besoin. Les pistes écartées par la personne restent écartées.
 */
export function groupHelpers(opps = ANY(), questId = "", needText = "", language = "fr") {
  const needle = needText.trim().toLowerCase();
  const quests = new Map();
  for (const o of rows(opps)) {
    if (o.direction !== "help_for_you") continue;
    if (questId && o.quest_id !== questId) continue;
    if (o.my_verdict === "not_relevant") continue;
    if (needle && !String(o.need_label ?? "").toLowerCase().includes(needle)) continue;
    if (!quests.has(o.quest_id)) {
      quests.set(o.quest_id, {
        quest_id: o.quest_id,
        quest: o.quest_title,
        opportunities_url: `${SITE}/quests/${o.quest_id}?tab=activity`,
        needs: new Map(),
      });
    }
    const q = quests.get(o.quest_id);
    const key = `${o.need_kind ?? ""}:${o.need_label ?? ""}`;
    if (!q.needs.has(key)) q.needs.set(key, { need: o.need_label, kind: o.need_kind ?? null, helpers: [] });
    q.needs.get(key).helpers.push({
      name: o.helper_name ?? null,
      type: o.helper_type === "profile" ? "person" : o.helper_type === "company" ? "organisation" : o.helper_type,
      url: Object(HELPER_PATH)[o.helper_type] ? SITE + Object(HELPER_PATH)[o.helper_type] + o.helper_id : null,
      skill: o.capability_label ?? null,
      // Une compétence seulement déduite par le moteur est une piste, pas une affirmation.
      confirmed_by_them: o.capability_status === "confirmed",
      why: (language === "en" ? o.reason_en : o.reason_fr) ?? o.reason_fr ?? o.reason_en ?? null,
      book_url: o.capability_service_url ? SITE + o.capability_service_url : null,
      already_asked: !!o.request_sent,
      done: !!o.done,
      match_id: o.match_id,
    });
  }
  return Array.from(quests.values(), (q) => ({ ...q, needs: Array.from(q.needs.values()) }));
}
