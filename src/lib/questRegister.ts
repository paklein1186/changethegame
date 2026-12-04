/**
 * Registre d'une quête et tâches internes ou ouvertes (décision de PA du 4/12/2026). La base décide de l'accès
 * (quest_access_level, can_read_quest_task, take_quest_task, log_task_hours) ; ces règles servent seulement à n'afficher
 * que les actions qu'elle acceptera.
 */

/** Niveaux du registre, du plus léger au plus fort. */
export const REGISTER_LEVELS = ["suivi", "contributeur", "equipe", "lead"] as const;
export type RegisterLevel = (typeof REGISTER_LEVELS)[number];

/** Rôles d'une entité liée à une quête (guild_entity_links.quest_id). */
export const QUEST_LINK_ROLES = ["place_concerned", "partner", "funder", "sponsor"] as const;
export type QuestLinkRole = (typeof QUEST_LINK_ROLES)[number];

export type TaskVisibility = "interne" | "ouverte" | null;

const ADMIN_ROLES = new Set(["ADMIN", "OWNER", "HOST", "CO_HOST"]);

/**
 * Niveau affiché pour une ligne du registre. Sans niveau, c'est une participation d'avant le registre :
 * la base la traite comme « équipe », ou « lead » pour un rôle d'administration (« legacy » à l'écran).
 */
export function registerLevelOf(row: { access_level?: string | null; role?: string | null }): RegisterLevel | "legacy" {
  const lvl = row.access_level;
  if (lvl && (REGISTER_LEVELS as readonly string[]).includes(lvl)) return lvl as RegisterLevel;
  return "legacy";
}

/** Niveau d'accès effectif d'une ligne, comme la base le calcule (quest_register_level), sans les dates. */
export function effectiveRegisterLevel(row: { access_level?: string | null; role?: string | null }): RegisterLevel {
  const lvl = registerLevelOf(row);
  if (lvl !== "legacy") return lvl;
  return ADMIN_ROLES.has(String(row.role ?? "").toUpperCase()) ? "lead" : "equipe";
}

/** Une ligne du registre est échue (date de fin passée) : elle ne donne plus d'accès. */
export const registerExpired = (endsAt: string | null | undefined, now = Date.now()): boolean =>
  !!endsAt && Date.parse(endsAt) <= now;

/** Date de fin d'un champ jour (inclus) ; vide : sans fin. */
export const endOfDayIso = (day: string): string | null => (day ? new Date(`${day}T23:59:59`).toISOString() : null);

interface TaskLike {
  visibility?: string | null;
  status?: string | null;
  assignee_user_ids?: string[] | null;
}

/**
 * Ce que la personne connectée peut faire d'une tâche, d'après ce que la base acceptera :
 * prendre une tâche ouverte qu'elle voit (quête non close, tâche non terminée), déclarer des heures sur une tâche
 * qui lui est assignée.
 */
export function taskActions(task: TaskLike, userId: string | null | undefined, opts: { questClosed?: boolean } = {}) {
  const mine = !!userId && (task.assignee_user_ids ?? []).includes(userId);
  const open = task.visibility === "ouverte";
  const done = task.status === "DONE";
  return {
    canTake: !!userId && open && !done && !mine && !opts.questClosed,
    canLogHours: mine,
  };
}

/** Heures acceptées par log_task_hours : plus de 0, 24 au plus, au quart d'heure. */
export function parseHours(v: string): number | null {
  const n = Number(String(v).replace(",", "."));
  if (!Number.isFinite(n) || n <= 0 || n > 24) return null;
  return Math.round(n * 4) / 4;
}
