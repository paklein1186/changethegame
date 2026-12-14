/**
 * Outils du connecteur demandés par l'assistant d'une personne (2026-12-14) : ses compétences (secteur, retrait), les
 * sous-tâches qu'elle porte (modifier, faire, rendre), le statut des quêtes qu'elle mène et ses dossiers d'intégration
 * en attente. Chaque outil écrit avec les droits de la personne (la base décide) ; ce module ne contient que les
 * règles pures, testées, qui reproduisent celles des écrans.
 *
 * esbuild efface les annotations au regroupement : chaque paramètre a une valeur par défaut (ANY()).
 */
import { valueProblem } from "./entityProfiles";

const ANY = (): any => JSON.parse("null");
const SITE = "https://changethegame.xyz";

// ── Compétences ──────────────────────────────────────────────────────────────

const norm = (s = ANY()) => (typeof s === "string" ? s.toLowerCase().replace(/\s+/g, " ").trim() : "");
const labelIn = (c = ANY(), lang = "fr") => {
  const v = Object(c.label_i18n ?? {})[lang];
  return typeof v === "string" && v.trim() ? v.trim() : String(c.label ?? "");
};

/**
 * Les compétences qui sont la même que `target` : même libellé en français ou en anglais (comme groupCapabilities sur
 * l'écran, où un retrait ou un changement de secteur vaut pour tout le groupe, AGENTS.md « Capabilities »). Le groupe
 * contient toujours `target` lui-même.
 */
export function skillGroupIds(target = ANY(), all = ANY()) {
  const t = Object(target ?? {});
  const ids = new Set<string>([String(t.id)]);
  for (const c of Array.from(Object(Array.isArray(all) ? all : []), (r) => Object(r))) {
    if (c.id === t.id || c.is_domain) continue;
    if (["fr", "en"].some((lang) => norm(labelIn(c, lang)) !== "" && norm(labelIn(c, lang)) === norm(labelIn(t, lang)))) ids.add(String(c.id));
  }
  return [...ids];
}

// ── Sous-tâches ──────────────────────────────────────────────────────────────

/** La personne porte la tâche : dans la liste des porteurs, ou dans l'ancienne colonne. */
export function isAssignee(subtask = ANY(), userId = "") {
  const s = Object(subtask ?? {});
  const list = Array.isArray(s.assignee_user_ids) ? s.assignee_user_ids.map(String) : [];
  return !!userId && (s.assignee_user_id === userId || list.includes(userId));
}

export const isDone = (subtask = ANY()) => String(Object(subtask ?? {}).status ?? "").toUpperCase() === "DONE";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const validDate = (d = "") => DATE.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().startsWith(d);

/**
 * Ce que la personne peut changer d'une tâche qu'elle porte, comme sur la page de la quête : titre, description,
 * échéance, et son avancement (à faire, en cours). « Faite » passe par complete_my_subtask, qui écrit la contribution.
 */
export function subtaskEdit(changes = ANY()) {
  const c = Object(changes ?? {});
  const patch = Object({});
  const rejected = new Array<string>();
  if (c.title !== undefined) {
    const title = String(c.title ?? "").trim();
    const problem = valueProblem("title", title);
    if (title.length < 2 || title.length > 300) rejected.push("title: between 2 and 300 characters");
    else if (problem) rejected.push(problem);
    else patch.title = title;
  }
  if (c.description !== undefined) {
    const description = c.description === null ? "" : String(c.description).trim();
    const problem = valueProblem("description", description || null);
    if (description.length > 5000) rejected.push("description: 5000 characters at most");
    else if (problem) rejected.push(problem);
    else patch.description = description || null;
  }
  if (c.due_date !== undefined) {
    const due = c.due_date === null || c.due_date === "" ? null : String(c.due_date);
    if (due !== null && !validDate(due)) rejected.push("due_date: a real date in YYYY-MM-DD format, or null to clear it");
    else patch.due_date = due;
  }
  if (c.status !== undefined) {
    const status = String(c.status ?? "").toUpperCase();
    if (status === "DONE") rejected.push("status: to mark the task done, use complete_my_subtask (it records the contribution)");
    else if (!["TODO", "IN_PROGRESS"].includes(status)) rejected.push("status: TODO or IN_PROGRESS");
    else patch.status = status;
  }
  return { patch, rejected };
}

/**
 * La contribution d'une tâche faite, la même que src/lib/subtaskContribution.ts (tableau de la home, page de la quête,
 * close_quest) : une demi-journée pondérée par la tâche, du temps (TIME). Recopiée ici avec des valeurs par défaut
 * pour la fonction générée ; un test vérifie qu'elles restent identiques.
 */
export function contributionRow(subtask = ANY(), userId = "", guildId = ANY()) {
  const s = Object(subtask ?? {});
  const weight = Number(s.contribution_weight) > 0 ? Number(s.contribution_weight) : 1;
  return {
    user_id: userId,
    quest_id: String(s.quest_id),
    guild_id: guildId ? String(guildId) : null,
    subtask_id: String(s.id),
    contribution_type: "TIME",
    title: `✓ ${s.title ?? ""}`.slice(0, 200),
    task_type: "general",
    half_days: 1,
    base_units: 1,
    weight_factor: weight,
    weighted_units: weight,
    ip_licence: "CC-BY-SA",
  };
}

// ── Statut d'une quête ───────────────────────────────────────────────────────

export const QUEST_STATUSES = ["DRAFT", "OPEN", "OPEN_FOR_PROPOSALS", "ACTIVE", "COMPLETED", "CANCELLED"] as const;

/**
 * Le changement de statut qu'un assistant peut faire, comme les réglages de la quête (statut + is_draft). Terminer
 * passe par « Clôturer la quête » (close_quest, puis les récompenses de fin distribuées par l'écran : AGENTS.md
 * « Close a quest through close_quest »), annuler rembourse les financements depuis l'écran, et une quête close se
 * rouvre depuis ses réglages : l'assistant renvoie la personne vers la page plutôt que de le faire à moitié.
 */
export function questStatusPlan(quest = ANY(), next = "") {
  const none: { status: string; is_draft: boolean } | null = ANY();
  const q = Object(quest ?? {});
  const settings = `${SITE}/quests/${q.id ?? ""}/settings`;
  const current = String(q.status ?? "").toUpperCase();
  if (!(QUEST_STATUSES as readonly string[]).includes(next)) {
    return { patch: none, refusal: `Unknown status ${next}: ${QUEST_STATUSES.join(", ")}.`, settings_url: settings };
  }
  if (next === "COMPLETED") {
    return { patch: none, settings_url: settings,
      refusal: "Closing a quest goes through the close_quest tool (the user types CLOSE to confirm) or « Clôturer la quête » in its settings (settings_url)." };
  }
  if (next === "CANCELLED") {
    return { patch: none, settings_url: settings,
      refusal: "Cancelling a quest refunds its funding and cannot be undone: the user does it from the quest's settings (settings_url)." };
  }
  if (q.closed_at || current === "COMPLETED" || current === "CANCELLED") {
    return { patch: none, settings_url: settings,
      refusal: "This quest is closed: only its leads can reopen it, from its settings (settings_url)." };
  }
  if (current === next) return { patch: none, refusal: "", unchanged: true, settings_url: settings };
  return { patch: { status: next, is_draft: next === "DRAFT" }, refusal: "", settings_url: settings };
}

// ── Dossiers d'intégration ───────────────────────────────────────────────────

/**
 * Les dossiers en attente de la personne, sans rien de leur contenu sauf le nom de l'organisation : ils contiennent des
 * extraits de documents internes (AGENTS.md « Network integration by AI »).
 */
export function draftList(rows = ANY()) {
  return Array.from(Object(Array.isArray(rows) ? rows : []), (r) => {
    const d = Object(r);
    const name = typeof d.organisation === "string" && d.organisation.trim() ? d.organisation.trim().slice(0, 200) : null;
    return {
      id: String(d.id),
      organisation: name,
      updated_at: d.updated_at ?? null,
      held: !!d.held_at,
      held_at: d.held_at ?? null,
      expires_at: d.expires_at ?? null,
      review_url: `${SITE}/integrer/${d.id}`,
    };
  });
}

// ── Clôture d'une quête ──────────────────────────────────────────────────────

/** Le mot que la personne écrit elle-même, en capitales, pour qu'un assistant clôture une quête (décision de PA, 2026-12-14). */
export const CLOSE_WORD = "CLOSE";

/** Vrai seulement pour « CLOSE » en capitales (espaces autour tolérés) : « close », « Close » ou « oui » ne suffisent pas. */
export const isCloseConfirmed = (text: string | null = ANY()): boolean => String(text ?? "").trim() === CLOSE_WORD;

/** Ce que la clôture fera, montré à la personne avant qu'elle écrive CLOSE. */
export function closePreview(quest = ANY(), statuses: (string | null)[] = ANY()) {
  const q = Object(quest ?? {});
  let done = 0;
  for (const s of statuses ?? []) if (s === "DONE") done += 1;
  return {
    quest_id: String(q.id ?? ""),
    title: String(q.title ?? ""),
    status: String(q.status ?? ""),
    subtasks_total: (statuses ?? []).length,
    subtasks_done: done,
    subtasks_unfinished: (statuses ?? []).length - done,
  };
}
