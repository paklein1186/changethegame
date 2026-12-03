import { ENTITY_KINDS, type EntityKind } from "@/lib/joinGuild";

/**
 * Badges définis par chaque guilde (migration 20261212090000_guild_badges.sql).
 * Statut, carte d'accès, fonction : les rôles de la guilde (entity_roles). Appartenance : des catégories qui rangent les
 * natures d'entité ; une nature dans une seule catégorie ; sans catégorie, toutes les natures sont acceptées.
 */

export const BADGE_FAMILIES = ["statut", "carte", "fonction"] as const;
export type BadgeFamily = (typeof BADGE_FAMILIES)[number];
export type BadgeDuration = "none" | "months" | "on_assign";

export interface GuildBadge {
  id: string;
  code: string | null;
  name: string;
  color: string | null;
  is_default: boolean;
  sort_order: number;
  level: number | null;
  requires_dues: boolean;
  family: BadgeFamily | null;
  how_obtained: string | null;
  validated_by: string | null;
  opens: string | null;
  duration: BadgeDuration;
  duration_months: number | null;
  /** Les membres peuvent le demander depuis /rejoindre ; un admin valide (request_guild_role). */
  requestable: boolean;
}

/** Badges rangés par famille, dans l'ordre du Handbook ; ceux qui n'en ont pas encore viennent à la fin. */
export function badgesByFamily<T extends Pick<GuildBadge, "family" | "sort_order">>(badges: T[]): { family: BadgeFamily | null; badges: T[] }[] {
  const groups = [...BADGE_FAMILIES, null].map((family) => ({
    family,
    badges: badges.filter((b) => (b.family ?? null) === family).sort((a, b) => a.sort_order - b.sort_order),
  }));
  return groups.filter((g) => g.badges.length > 0);
}

/** Champs envoyés à la base : textes vides → null, durée cohérente avec le nombre de mois. */
export function badgePatch(b: Pick<GuildBadge, "name" | "color" | "family" | "how_obtained" | "validated_by" | "opens" | "level" | "requires_dues" | "duration" | "duration_months" | "requestable">) {
  const text = (s: string | null | undefined, max: number) => (s ?? "").trim().slice(0, max) || null;
  const asked = b.duration_months == null || !Number.isFinite(Number(b.duration_months)) ? 12 : Number(b.duration_months);
  const months = b.duration === "months" ? Math.min(60, Math.max(1, Math.round(asked))) : null;
  return {
    name: b.name.trim().slice(0, 60),
    color: b.color,
    family: b.family,
    how_obtained: text(b.how_obtained, 160),
    validated_by: text(b.validated_by, 120),
    opens: text(b.opens, 300),
    level: b.level,
    requires_dues: b.requires_dues,
    duration: b.duration,
    duration_months: months,
    requestable: b.requestable,
  };
}

export interface AffiliationCategory { id?: string; name: string; color: string; natures: EntityKind[] }

export type CategoryProblem = { index: number; problem: "name" | "duplicate" | "empty" } | { index: number; problem: "twice"; nature: EntityKind };

/** Ce qui empêche d'enregistrer : nom vide ou en double, catégorie sans nature, nature rangée deux fois. */
export function categoryProblems(categories: AffiliationCategory[]): CategoryProblem[] {
  const problems: CategoryProblem[] = [];
  const names = new Map<string, number>();
  const natures = new Map<EntityKind, number>();
  categories.forEach((c, index) => {
    const name = c.name.trim().toLocaleLowerCase();
    if (!name) problems.push({ index, problem: "name" });
    else if (names.has(name)) problems.push({ index, problem: "duplicate" });
    else names.set(name, index);
    if (c.natures.length === 0) problems.push({ index, problem: "empty" });
    for (const nature of c.natures) {
      if (natures.has(nature)) problems.push({ index, problem: "twice", nature });
      else natures.set(nature, index);
    }
  });
  return problems;
}

/** Natures acceptées par la guilde ; null si elle n'a pas de catégorie (tout est accepté). */
export function acceptedKinds(categories: Pick<AffiliationCategory, "natures">[] | null | undefined): EntityKind[] | null {
  if (!categories?.length) return null;
  const kinds = new Set(categories.flatMap((c) => c.natures));
  return ENTITY_KINDS.filter((k) => kinds.has(k));
}

/** Natures qu'aucune catégorie ne range : elles ne peuvent plus être demandées. */
export function unrankedKinds(categories: Pick<AffiliationCategory, "natures">[]): EntityKind[] {
  const kinds = new Set(categories.flatMap((c) => c.natures));
  return ENTITY_KINDS.filter((k) => !kinds.has(k));
}

/** La catégorie d'une nature, telle que la base la calcule (affiliation_category). */
export function categoryOf<T extends Pick<AffiliationCategory, "natures">>(categories: T[], kind: EntityKind | null | undefined): T | null {
  return kind ? categories.find((c) => c.natures.includes(kind)) ?? null : null;
}
