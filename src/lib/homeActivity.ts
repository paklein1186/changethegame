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
};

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
