/**
 * Mon espace › Quêtes, rendu digeste (demande de PA, 28/12) : au lieu d'une longue grille de cartes identiques, les
 * quêtes se lisent par ce qui demande une action, par structure ou par dernière modification ; les terminées sont
 * repliées et les épinglées restent en tête.
 */
export type QuestBoardItem = {
  id: string;
  title: string;
  status: string;
  image: string | null;
  guildId: string | null;
  guildName: string | null;
  guildLogo: string | null;
  /** lead, equipe, contributeur ou suivi (registre). */
  level: string;
  myOpenTasks: number;
  openNeeds: number;
  /** Besoins supposés que la personne peut valider (responsables seulement) : affichés, pas comptés dans « À traiter ». */
  suggestions: number;
  /** Réponses à ses besoins qui attendent sa décision (`home_pending_actions`, need_response). */
  responses: number;
  lastActivity: string | null;
  pinned: boolean;
  isClient: boolean;
};

export const QUEST_VIEWS = ["todo", "guild", "recent"] as const;
export type QuestView = (typeof QUEST_VIEWS)[number];
export const isQuestView = (v: unknown): v is QuestView => QUEST_VIEWS.includes(v as QuestView);

export type QuestGroup = {
  /** Clé stable : pinned, todo, active, closed, guild:<id>, noguild, all. */
  key: string;
  label?: string | null;
  logo?: string | null;
  items: QuestBoardItem[];
  /** Replié par défaut (terminées). */
  collapsed?: boolean;
};

const CLOSED = ["COMPLETED", "CANCELLED", "ARCHIVED"];
export const isClosedQuest = (q: Pick<QuestBoardItem, "status">) => CLOSED.includes(String(q.status).toUpperCase());

/**
 * Ce qui attend la personne sur la quête : ses tâches et les réponses à ses besoins qui attendent sa décision (PA,
 * 28/12 : avec les besoins supposés et les besoins ouverts, 92 quêtes sur 120 « demandaient votre attention »). Les
 * besoins supposés se valident dans l'Assistant et restent visibles en pastille.
 */
export function attention(q: QuestBoardItem): number {
  return q.responses * 3 + q.myOpenTasks * 2;
}

const byRecent = (a: QuestBoardItem, b: QuestBoardItem) => (b.lastActivity ?? "").localeCompare(a.lastActivity ?? "");
const byAttention = (a: QuestBoardItem, b: QuestBoardItem) => attention(b) - attention(a) || byRecent(a, b);

export function groupQuests(items: QuestBoardItem[], view: QuestView): QuestGroup[] {
  const pinned = items.filter((q) => q.pinned && !isClosedQuest(q)).sort(byRecent);
  const open = items.filter((q) => !q.pinned && !isClosedQuest(q));
  const closed = items.filter(isClosedQuest).sort(byRecent);
  const groups: QuestGroup[] = [];
  if (pinned.length) groups.push({ key: "pinned", items: pinned });

  if (view === "todo") {
    const todo = open.filter((q) => attention(q) > 0).sort(byAttention);
    const rest = open.filter((q) => attention(q) === 0).sort(byRecent);
    if (todo.length) groups.push({ key: "todo", items: todo });
    if (rest.length) groups.push({ key: "active", items: rest });
  } else if (view === "guild") {
    const byGuild = new Map<string, QuestGroup>();
    const none: QuestBoardItem[] = [];
    for (const q of open) {
      if (!q.guildId) { none.push(q); continue; }
      const g = byGuild.get(q.guildId) ?? { key: `guild:${q.guildId}`, label: q.guildName, logo: q.guildLogo, items: [] };
      g.items.push(q);
      byGuild.set(q.guildId, g);
    }
    const total = (g: QuestGroup) => g.items.reduce((n, q) => n + attention(q), 0);
    const guilds = [...byGuild.values()].map((g) => ({ ...g, items: g.items.sort(byAttention) }))
      .sort((a, b) => total(b) - total(a) || b.items.length - a.items.length || String(a.label).localeCompare(String(b.label)));
    groups.push(...guilds);
    if (none.length) groups.push({ key: "noguild", items: none.sort(byAttention) });
  } else {
    if (open.length) groups.push({ key: "all", items: [...open].sort(byRecent) });
  }

  if (closed.length) groups.push({ key: "closed", items: closed, collapsed: true });
  return groups;
}
