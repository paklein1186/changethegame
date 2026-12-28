/**
 * Explorer › Besoins : filtres par compétence, par guilde administrée et par thème de la quête (PA, 28/12).
 * Gardés dans l'adresse (?skill=, ?guild=, ?topic=) comme les autres filtres. Dès que l'un d'eux est choisi, l'écran
 * lit `explore_needs_filtered` (besoins des quêtes seulement : un besoin sans quête n'a ni guilde, ni thème, ni
 * proximité calculée) ; sinon `explore_open_needs`, comme avant.
 */
export interface NeedsExtraFilters { skill: string; guild: string; topic: string }

export function needsExtraFilters(params: URLSearchParams): NeedsExtraFilters {
  return { skill: params.get("skill") ?? "", guild: params.get("guild") ?? "", topic: params.get("topic") ?? "" };
}

export function hasExtraFilter(f: NeedsExtraFilters): boolean {
  return !!(f.skill || f.guild || f.topic);
}

export function filteredNeedsArgs<T extends object>(base: T, f: NeedsExtraFilters) {
  return { ...base, p_capability_id: f.skill || null, p_guild_id: f.guild || null, p_topic_id: f.topic || null };
}

/** Une ligne d'explore_needs_filtered, mise à la forme d'explore_open_needs (besoin de quête). */
export function asQuestNeedRow<T extends object>(row: T): T & { need_kind: "quest" } & Record<
  "bearer_type" | "bearer_id" | "bearer_name" | "bearer_logo" | "contract_type" | "remote_policy" | "location_text", null> {
  return {
    ...row, need_kind: "quest" as const, bearer_type: null, bearer_id: null, bearer_name: null, bearer_logo: null,
    contract_type: null, remote_policy: null, location_text: null,
  };
}

export interface FilterOption { kind: "topic" | "guild"; id: string; label: string; need_count: number }

export function splitFilterOptions(rows: readonly FilterOption[]) {
  return { topics: rows.filter((r) => r.kind === "topic"), guilds: rows.filter((r) => r.kind === "guild") };
}
