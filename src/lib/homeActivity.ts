/**
 * Home connectée : « Mes quêtes en cours » (`my_active_quests`) et « Ce qui bouge dans mes guildes »
 * (`my_guilds_activity`), deux requêtes SECURITY INVOKER : la base décide de ce que la personne voit.
 */
export type ActiveQuest = {
  quest_id: string;
  title: string;
  status: string;
  guild_id: string | null;
  guild_name: string | null;
  my_level: string;
  last_update_title: string | null;
  last_update_at: string | null;
  open_needs: number;
  my_open_tasks: number;
  next_task_title: string | null;
  next_task_due: string | null;
  last_activity_at: string | null;
  /** Dernière ouverture de la quête par la personne (`quest_visits`), null si jamais. */
  last_viewed_at: string | null;
  /** Nouvelles publiées, tâches modifiées et personnes arrivées ces 30 derniers jours. */
  activity_30d: number;
  quest_created_at: string | null;
};

/** Tris de « Mes quêtes en cours », dans l'ordre du menu. */
export const QUEST_SORTS = ["viewed", "active", "recent", "todo"] as const;
export type QuestSort = (typeof QUEST_SORTS)[number];
/** Tri appliqué tant que la personne n'en a pas choisi un autre : plus de tâches à faire (demande de PA, 11/12). */
export const DEFAULT_QUEST_SORT: QuestSort = "todo";
export const isQuestSort = (v: unknown): v is QuestSort => QUEST_SORTS.includes(v as QuestSort);

const time = (d: string | null | undefined) => (d ? new Date(d).getTime() : -Infinity);
const byTimeDesc = (a: string | null | undefined, b: string | null | undefined) => time(b) - time(a);
const byDueAsc = (a: string | null, b: string | null) => (a ? time(a) : Infinity) - (b ? time(b) : Infinity);

/**
 * Trie les quêtes : dernières consultées (jamais ouvertes ensuite, par dernière activité), plus actives sur 30 jours,
 * plus récemment créées, ou celles où la personne a le plus de tâches à faire (la plus urgente d'abord à égalité).
 */
export function sortActiveQuests(list: ActiveQuest[], sort: QuestSort): ActiveQuest[] {
  const out = [...list];
  const recentActivity = (a: ActiveQuest, b: ActiveQuest) => byTimeDesc(a.last_activity_at, b.last_activity_at);
  switch (sort) {
    case "viewed":
      return out.sort((a, b) => byTimeDesc(a.last_viewed_at, b.last_viewed_at) || recentActivity(a, b));
    case "active":
      return out.sort((a, b) => (b.activity_30d ?? 0) - (a.activity_30d ?? 0) || recentActivity(a, b));
    case "recent":
      return out.sort((a, b) => byTimeDesc(a.quest_created_at, b.quest_created_at));
    case "todo":
      return out.sort((a, b) => (b.my_open_tasks ?? 0) - (a.my_open_tasks ?? 0) || byDueAsc(a.next_task_due, b.next_task_due) || recentActivity(a, b));
  }
}

export type GuildActivity = {
  guild_id: string;
  name: string;
  logo_url: string | null;
  posts: number;
  last_post: string | null;
  last_post_at: string | null;
  new_members: number;
  new_quests: number;
  last_quest_id: string | null;
  last_quest_title: string | null;
  last_activity_at: string | null;
};

/** Niveau du registre affiché sur la carte ; un niveau inconnu se lit comme l'équipe (règle des lignes anciennes). */
export const questLevelKey = (level: string | null | undefined) =>
  level === "lead" || level === "contributeur" ? level : "equipe";

/** Texte d'un post réduit à une ligne : mentions `@[Nom](id)` remplacées par le nom. */
export const postExcerpt = (content: string | null | undefined, max = 110) => {
  const text = (content ?? "").replace(/@\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/\s+/g, " ").trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
};

/** Une échéance dépassée se signale ; les dates sont des jours (`date`), comparés au jour local. */
export const isOverdue = (due: string | null | undefined, today = new Date()) => {
  if (!due) return false;
  const d = new Date(`${due.slice(0, 10)}T23:59:59`);
  return d.getTime() < today.getTime();
};
