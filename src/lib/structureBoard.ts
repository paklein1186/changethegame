/**
 * Mon espace › Structures, rendu digeste (PA, 28/12 : « afficher des trucs pertinents en fonction des profils ») :
 * les guildes et organisations où quelque chose attend la personne d'abord, avec ces demandes (lues par
 * `home_pending_actions()`, la même source que « À traiter »), puis celles qu'elle administre, puis celles dont elle
 * est membre, repliées quand elles sont nombreuses.
 */
import { sortPending, type PendingAction } from "./pendingActions";

export type StructureItem = {
  type: "guild" | "company";
  id: string;
  name: string;
  logo: string | null;
  role: string | null;
  pending: PendingAction[];
};

export type StructureGroup = { key: "attention" | "admin" | "member"; items: StructureItem[]; collapsed?: boolean };

export const isAdminRole = (role: string | null | undefined) => ["ADMIN", "OWNER"].includes(String(role ?? "").toUpperCase());

/** Au-delà, les structures dont la personne est seulement membre sont repliées (si d'autres groupes existent). */
export const MEMBER_FOLD = 6;

/** Les demandes en attente rattachées à une structure, par son type et son id. */
export function pendingFor(type: StructureItem["type"], id: string, actions: PendingAction[] | null | undefined): PendingAction[] {
  const ctype = type === "guild" ? "GUILD" : "COMPANY";
  return sortPending((actions ?? []).filter((a) => a.context_type === ctype && a.context_id === id));
}

export function groupStructures(items: StructureItem[]): StructureGroup[] {
  const total = (s: StructureItem) => s.pending.reduce((n, a) => n + a.total, 0);
  const byName = (a: StructureItem, b: StructureItem) => a.name.localeCompare(b.name);
  const attention = items.filter((s) => total(s) > 0).sort((a, b) => total(b) - total(a) || byName(a, b));
  const admin = items.filter((s) => total(s) === 0 && isAdminRole(s.role)).sort(byName);
  const member = items.filter((s) => total(s) === 0 && !isAdminRole(s.role)).sort(byName);
  const groups: StructureGroup[] = [];
  if (attention.length) groups.push({ key: "attention", items: attention });
  if (admin.length) groups.push({ key: "admin", items: admin });
  if (member.length) groups.push({ key: "member", items: member, collapsed: groups.length > 0 && member.length > MEMBER_FOLD });
  return groups;
}
