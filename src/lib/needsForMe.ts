/**
 * Explorer › Besoins › « Pour moi » (PA's decision, 2026-12-14: the Opportunities tab is gone; what is left is the
 * open quests and the needs written in quests that match the person's skills).
 * Rows come from `get_opportunities('me')`, the matching engine's own results with the reader's rights: nothing is
 * scored here. Only the person's own confirmed skills count (matching uses confirmed skills only); the quests whose
 * team they already belong to come first, the others in an order drawn per display (seeded shuffle, as the home digest).
 */
import { seededShuffle } from "@/lib/digestSelection";

export type NeedsScope = "me" | "me_and_guilds" | "all";
export const NEEDS_SCOPES: NeedsScope[] = ["me", "me_and_guilds", "all"];
/** Filters of the needs list (`explore_needs`); « Pour moi » is a selection and has none. */
export const NEEDS_FILTER_KEYS = ["territory", "category", "q", "skill", "guild", "topic"] as const;

/** What `get_opportunities` returns that this view reads (see `Opportunity` in OpportunitiesPanel). */
export interface ForMeMatch {
  match_id: string;
  direction: string;
  quest_id: string;
  quest_title: string;
  need_label: string;
  need_kind: string;
  need_category: string;
  helper_type: string;
  helper_id: string;
  capability_id?: string;
  capability_label: string;
  capability_status: string;
  capability_label_i18n?: Record<string, string>;
  territory_names: string[] | null;
  my_verdict: string | null;
  done?: boolean;
}

export interface ForMeNeed {
  matchId: string;
  label: string;
  kind: "explicit" | "implied";
  category: string;
  capabilityLabel: string;
  capabilityI18n?: Record<string, string>;
  helpOffered: boolean;
}

export interface ForMeQuest {
  questId: string;
  questTitle: string;
  territoryNames: string[];
  inTeam: boolean;
  needs: ForMeNeed[];
}

export interface ForMeSelection {
  quests: ForMeQuest[];
  /** Needs matched only by skills the person has not confirmed yet: shown as an invitation to confirm them. */
  awaitingConfirmation: number;
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/**
 * Scope shown by the Needs tab. Visitors only see every need. For a signed-in person « Pour moi » is the default,
 * unless the address carries list filters without a scope (a filtered view shared before « Pour moi » existed):
 * then the filtered list of every need, so the link still shows what it showed.
 */
export function needsScope(params: URLSearchParams, isGuest: boolean): NeedsScope {
  if (isGuest) return "all";
  const scope = params.get("scope") ?? "";
  if ((NEEDS_SCOPES as string[]).includes(scope)) return scope as NeedsScope;
  return NEEDS_FILTER_KEYS.some((k) => params.get(k)) ? "all" : "me";
}

/** Address parameters after picking a scope chip. « Pour moi » drops the list filters, which it does not apply. */
export function paramsForScope(params: URLSearchParams, scope: NeedsScope): URLSearchParams {
  const next = new URLSearchParams(params);
  if (scope === "me") {
    next.delete("scope");
    for (const k of NEEDS_FILTER_KEYS) next.delete(k);
  } else {
    next.set("scope", scope);
  }
  return next;
}

/** One card per quest, its matched needs (written ones before assumed ones), team quests first, then shuffled. */
export function selectNeedsForMe(
  rows: readonly ForMeMatch[],
  opts: { userId: string; teamQuestIds?: ReadonlySet<string>; seed: number },
): ForMeSelection {
  const mine = rows.filter((r) =>
    r.direction === "you_can_help" && r.helper_type === "profile" && r.helper_id === opts.userId
    && r.my_verdict !== "not_relevant" && !r.done);
  const confirmed = mine.filter((r) => r.capability_status === "confirmed");

  const byQuest = new Map<string, ForMeQuest>();
  const seenNeed = new Set<string>();
  for (const r of confirmed) {
    const needKey = `${r.quest_id}|${norm(r.need_label)}`;
    if (seenNeed.has(needKey)) continue; // the first row is the engine's best match for this need
    seenNeed.add(needKey);
    let quest = byQuest.get(r.quest_id);
    if (!quest) {
      quest = {
        questId: r.quest_id,
        questTitle: r.quest_title,
        territoryNames: r.territory_names ?? [],
        inTeam: !!opts.teamQuestIds?.has(r.quest_id),
        needs: [],
      };
      byQuest.set(r.quest_id, quest);
    }
    quest.needs.push({
      matchId: r.match_id,
      label: r.need_label,
      kind: r.need_kind === "implied" ? "implied" : "explicit",
      category: r.need_category,
      capabilityLabel: r.capability_label,
      capabilityI18n: r.capability_label_i18n,
      helpOffered: r.my_verdict === "help",
    });
  }
  for (const q of byQuest.values()) {
    q.needs = [...q.needs.filter((n) => n.kind === "explicit"), ...q.needs.filter((n) => n.kind === "implied")];
  }

  const awaiting = new Set(mine
    .filter((r) => r.capability_status !== "confirmed")
    .map((r) => `${r.quest_id}|${norm(r.need_label)}`)
    .filter((k) => !seenNeed.has(k)));

  const shuffled = seededShuffle([...byQuest.values()], opts.seed);
  return {
    quests: [...shuffled.filter((q) => q.inTeam), ...shuffled.filter((q) => !q.inTeam)],
    awaitingConfirmation: awaiting.size,
  };
}
