/** Demandes de badge (20261217090000_guild_role_requests.sql) : erreurs de la base traduites en clés d'écran. */
export type RoleRequestError =
  | "not_requestable" | "already_held" | "follow_first" | "dues_required"
  | "already_decided" | "end_in_past" | "need_end" | "dues_not_in_order" | "other";

export function roleRequestError(message: string | null | undefined): RoleRequestError {
  const m = message ?? "";
  for (const code of ["not_requestable", "already_held", "follow_first", "dues_required", "already_decided", "end_in_past"] as const) {
    if (m.includes(code)) return code;
  }
  // Messages des déclencheurs d'attribution (enforce_role_dues, apply_role_duration).
  if (/date de fin/i.test(m)) return "need_end";
  if (/cotisation requise/i.test(m)) return "dues_not_in_order";
  return "other";
}

export interface RequestableRole { id: string; name: string; color: string | null; how_obtained: string | null; opens: string | null; validated_by: string | null; requires_dues: boolean }
export interface MyRoleRequest { id: string; entity_role_id: string; status: "pending" | "approved" | "refused" | "canceled"; created_at: string }

/** Ce que la personne voit pour chaque badge demandable : déjà obtenu, en attente, refusé (redemandable) ou à demander. */
export function roleRequestState(roleId: string, held: Set<string>, requests: MyRoleRequest[]): "held" | "pending" | "refused" | "open" {
  if (held.has(roleId)) return "held";
  const last = requests.filter((r) => r.entity_role_id === roleId && r.status !== "canceled")
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  if (last?.status === "pending") return "pending";
  if (last?.status === "refused") return "refused";
  return "open";
}

export interface GuildBadgeForMe extends RequestableRole {
  code: string | null; family: "statut" | "carte" | "fonction" | null; requestable: boolean; is_default: boolean; sort_order: number;
}
export type BadgeForMeState = "held" | "pending" | "refused" | "open" | "viaPlan" | "byGuild";

/**
 * Sur /rejoindre, chaque badge de la guilde : obtenu, venu avec une formule, à demander (avec l'état de la demande)
 * ou attribué par la guilde seule. Une demande en attente reste visible même si la guilde a décoché « demandable ».
 */
export function badgeForMe(role: Pick<GuildBadgeForMe, "id" | "code" | "requestable" | "is_default">, held: Set<string>, requests: MyRoleRequest[], planCodes: Set<string>): BadgeForMeState {
  if (held.has(role.id)) return "held";
  if (role.code && planCodes.has(role.code)) return "viaPlan";
  const state = roleRequestState(role.id, held, requests);
  if (state === "pending") return state;
  if (!role.requestable || role.is_default) return "byGuild";
  return state;
}
