import type { EntityMethodologies } from "@/hooks/useMethodologies";

/**
 * Méthodologies d'une guilde ou d'une organisation (PA, 2026-12-14) : pas d'onglet sur sa page, un bloc de six au plus
 * dans l'aperçu (éditées, puis utilisées, puis pratiquées par ses membres, sans doublon), et « Voir les N » qui ouvre
 * Explorer › Méthodologies filtré sur la structure (`?structure=GUILD:<id>`).
 */
export const ENTITY_METHODOLOGIES_SHOWN = 6;

export type StructureRef = { type: "GUILD" | "COMPANY"; id: string };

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
  for (const m of [...data.published, ...data.uses, ...data.members]) ids.add(m.methodology_id);
  return ids;
}

/** Ce que le bloc montre : les six premières dans l'ordre éditées → utilisées → pratiquées, et le total. */
export function entityMethodologyBlock(data: EntityMethodologies | undefined, limit = ENTITY_METHODOLOGIES_SHOWN) {
  const seen = new Set<string>();
  const take = <T extends { methodology_id: string }>(rows: T[]) => {
    const out: T[] = [];
    for (const r of rows) {
      if (seen.has(r.methodology_id) || seen.size >= limit) continue;
      seen.add(r.methodology_id);
      out.push(r);
    }
    return out;
  };
  const published = take(data?.published ?? []);
  const uses = take(data?.uses ?? []);
  const members = take(data?.members ?? []);
  return { published, uses, members, total: entityMethodologyIds(data).size };
}
