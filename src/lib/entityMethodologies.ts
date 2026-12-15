import type { EntityMethodologies, MethodologyActivity } from "@/hooks/useMethodologies";

/**
 * Méthodologies d'une guilde ou d'une organisation.
 * - Une guilde a un onglet « Méthodologies » (PA, 2026-12-15) dès qu'elle en référence, en édite, en emploie ou que
 *   ses membres en pratiquent : la guilde qui centralise les fiches (AGORA 2030) y montre son catalogue
 *   (`methodologies.catalog_guild_id`, groupe « Catalogue », en premier), chaque autre guilde celles qui lui sont
 *   propres. Son aperçu n'en montre que quatre, les plus actives, et « Voir les N » ouvre l'onglet.
 * - Une organisation garde le bloc de six et « Voir les N » vers Explorer › Méthodologies filtré
 *   (`?structure=COMPANY:<id>`).
 */
export const ENTITY_METHODOLOGIES_SHOWN = 6;
export const GUILD_METHODOLOGIES_OVERVIEW = 4;

export type StructureRef = { type: "GUILD" | "COMPANY"; id: string };
export type MethodologyRelation = "catalog" | "published" | "uses" | "members";

/** Ordre des groupes : le catalogue d'abord quand il existe, puis éditées, employées, pratiquées par les membres. */
export const METHODOLOGY_RELATIONS: readonly MethodologyRelation[] = ["catalog", "published", "uses", "members"];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const structureParam = (ref: StructureRef) => `${ref.type}:${ref.id}`;

/** Lit `?structure=GUILD:<id>` ou `COMPANY:<id>` ; toute autre valeur est ignorée. */
export function parseStructureParam(value: string | null | undefined): StructureRef | null {
  const m = (value ?? "").match(/^(GUILD|COMPANY):(.+)$/i);
  if (!m || !UUID.test(m[2])) return null;
  return { type: m[1].toUpperCase() as StructureRef["type"], id: m[2].toLowerCase() };
}

/** Toutes les méthodologies liées à la structure, une fois chacune. */
export function entityMethodologyIds(data: EntityMethodologies | undefined): Set<string> {
  const ids = new Set<string>();
  if (!data) return ids;
  for (const m of [...(data.catalog ?? []), ...data.published, ...data.uses, ...data.members]) ids.add(m.methodology_id);
  return ids;
}

/**
 * Le lien le plus fort de chaque méthodologie avec la structure, dans l'ordre des groupes : au catalogue de la guilde,
 * sinon éditée, sinon employée, sinon pratiquée par ses membres. Le catalogue l'emporte : c'est l'ensemble que la guilde
 * rassemble, une fiche qu'elle édite et référence aussi y reste.
 */
export function methodologyRelations(data: EntityMethodologies | undefined): Map<string, MethodologyRelation> {
  const out = new Map<string, MethodologyRelation>();
  for (const m of data?.members ?? []) out.set(m.methodology_id, "members");
  for (const m of data?.uses ?? []) out.set(m.methodology_id, "uses");
  for (const m of data?.published ?? []) out.set(m.methodology_id, "published");
  for (const m of data?.catalog ?? []) out.set(m.methodology_id, "catalog");
  return out;
}

/**
 * Activité d'une méthodologie pour une structure : ses praticien·nes partout, les structures qui l'emploient (×2), et
 * les membres de la structure qui la pratiquent (×3, c'est ce qui la rend vivante ici).
 */
export function methodologyActivityScore(activity: MethodologyActivity | undefined, peopleHere = 0): number {
  return (activity?.practitioners ?? 0) + 2 * (activity?.structures ?? 0) + 3 * peopleHere;
}

/** Les méthodologies de la structure, de la plus active à la moins active (puis la plus récemment mise à jour). */
export function rankEntityMethodologies(data: EntityMethodologies | undefined, activity: Map<string, MethodologyActivity> | undefined): string[] {
  const peopleHere = new Map<string, number>();
  const updated = new Map<string, string>();
  for (const m of data?.members ?? []) peopleHere.set(m.methodology_id, m.people.length);
  for (const m of [...(data?.members ?? []), ...(data?.uses ?? []), ...(data?.published ?? []), ...(data?.catalog ?? [])]) {
    if (m.updated_at && (updated.get(m.methodology_id) ?? "") < m.updated_at) updated.set(m.methodology_id, m.updated_at);
  }
  return [...entityMethodologyIds(data)].sort((a, b) =>
    methodologyActivityScore(activity?.get(b), peopleHere.get(b)) - methodologyActivityScore(activity?.get(a), peopleHere.get(a))
    || (updated.get(b) ?? "").localeCompare(updated.get(a) ?? "")
    || a.localeCompare(b));
}

/**
 * Ce que le bloc montre : `limit` méthodologies au plus, groupées en catalogue → éditées → employées → pratiquées, et
 * le total.
 * Avec `rankedIds`, ce sont les premières de ce classement ; sinon les premières de chaque groupe dans l'ordre.
 */
export function entityMethodologyBlock(data: EntityMethodologies | undefined, limit = ENTITY_METHODOLOGIES_SHOWN, rankedIds?: string[]) {
  const relations = methodologyRelations(data);
  const kept = new Set<string>();
  if (rankedIds) {
    for (const id of rankedIds) if (kept.size < limit && relations.has(id)) kept.add(id);
  } else {
    for (const m of [...(data?.catalog ?? []), ...(data?.published ?? []), ...(data?.uses ?? []), ...(data?.members ?? [])]) {
      if (kept.size < limit) kept.add(m.methodology_id);
    }
  }
  const order = rankedIds ? new Map(rankedIds.map((id, i) => [id, i])) : null;
  const pick = <T extends { methodology_id: string }>(rows: T[], relation: MethodologyRelation) => {
    const out = rows.filter((r) => kept.has(r.methodology_id) && relations.get(r.methodology_id) === relation);
    return order ? out.sort((a, b) => (order.get(a.methodology_id) ?? 0) - (order.get(b.methodology_id) ?? 0)) : out;
  };
  return {
    catalog: pick(data?.catalog ?? [], "catalog"),
    published: pick(data?.published ?? [], "published"),
    uses: pick(data?.uses ?? [], "uses"),
    members: pick(data?.members ?? [], "members"),
    total: relations.size,
  };
}
