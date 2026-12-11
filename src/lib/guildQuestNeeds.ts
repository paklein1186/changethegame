/**
 * Needs of a guild's quests, each with who could help: the quests' written needs (`quest_needs`, read with the
 * reader's rights) and the needs the matching engine assumes for them, joined to its suggestions
 * (`get_opportunities` for the guild: people, guilds and organisations whose skills match the need).
 */

export interface QuestNeedRow {
  id: string;
  quest_id: string;
  title: string;
  description: string | null;
  category: string | null;
  status: string | null;
  created_at?: string | null;
}

export interface NeedMatch {
  quest_id: string;
  need_label: string;
  need_kind: "explicit" | "implied";
  need_category: string;
  helper_type: "profile" | "guild" | "company";
  helper_id: string;
  helper_name: string | null;
  helper_avatar: string | null;
  capability_label: string;
  capability_status: string;
  capability_service_url?: string | null;
  capability_service_title?: string | null;
  score: number;
  my_verdict?: string | null;
}

export interface GuildNeed {
  key: string;
  /** quest_needs id; null for a need the engine assumes for the quest. */
  needId: string | null;
  questId: string;
  questTitle: string;
  title: string;
  description: string | null;
  category: string;
  kind: "explicit" | "implied";
  helpers: NeedMatch[];
}

const OPEN = new Set(["OPEN", "ACTIVE", "IN_PROGRESS"]);
const norm = (s: string) => s.trim().toLowerCase();
export const MAX_HELPERS = 3;

/** Best suggestions first, one card per helper, at most MAX_HELPERS per need. */
function pickHelpers(matches: NeedMatch[]): NeedMatch[] {
  const seen = new Set<string>();
  return [...matches]
    .filter((m) => m.my_verdict !== "not_relevant")
    .sort((a, b) => Number(b.capability_status === "confirmed") - Number(a.capability_status === "confirmed") || b.score - a.score)
    .filter((m) => {
      const k = `${m.helper_type}:${m.helper_id}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, MAX_HELPERS);
}

export function groupGuildNeeds(needs: QuestNeedRow[], matches: NeedMatch[], quests: { id: string; title: string }[]): GuildNeed[] {
  const titles = new Map(quests.map((q) => [q.id, q.title]));
  const byNeed = new Map<string, NeedMatch[]>();
  for (const m of matches) {
    if (!titles.has(m.quest_id)) continue;
    const k = `${m.quest_id}|${norm(m.need_label)}`;
    byNeed.set(k, [...(byNeed.get(k) ?? []), m]);
  }

  const out: GuildNeed[] = [];
  const written = new Set<string>();
  for (const n of needs) {
    if (!titles.has(n.quest_id) || !OPEN.has(String(n.status ?? "OPEN").toUpperCase())) continue;
    const key = `${n.quest_id}|${norm(n.title)}`;
    if (written.has(key)) continue;
    written.add(key);
    out.push({
      key, needId: n.id, questId: n.quest_id, questTitle: titles.get(n.quest_id)!, title: n.title,
      description: n.description, category: n.category ?? "GENERAL", kind: "explicit", helpers: pickHelpers(byNeed.get(key) ?? []),
    });
  }
  // Needs the engine assumes for these quests (shown by get_opportunities only to whom may see them).
  for (const [key, ms] of byNeed) {
    if (written.has(key) || ms[0].need_kind !== "implied") continue;
    out.push({
      key, needId: null, questId: ms[0].quest_id, questTitle: titles.get(ms[0].quest_id)!, title: ms[0].need_label,
      description: null, category: ms[0].need_category ?? "GENERAL", kind: "implied", helpers: pickHelpers(ms),
    });
  }
  // Written needs before assumed ones; within each, needs someone could already help with first.
  return out.sort((a, b) =>
    Number(a.kind === "implied") - Number(b.kind === "implied")
    || Number(b.helpers.length > 0) - Number(a.helpers.length > 0)
    || a.questTitle.localeCompare(b.questTitle) || a.title.localeCompare(b.title));
}
