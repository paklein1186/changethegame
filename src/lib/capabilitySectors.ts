/**
 * Secteurs de compétences (PA, 2026-12-13, migration 20270116210000_capability_sectors.sql) : le profil range ses
 * compétences par thème du site (secteur → compétences précises). Le moteur propose, la personne valide
 * ou change ; un visiteur ne voit que les secteurs validés.
 */
export interface SectorFields {
  ids?: string[];
  id: string;
  sector_topic_id?: string | null;
  sector_confirmed?: boolean | null;
}

export interface SectorGroup<T> {
  /** null : sans secteur (« Autres compétences »). */
  sectorId: string | null;
  /** Au moins une entrée y est seulement proposée par le moteur. */
  proposed: boolean;
  items: T[];
}

/** Le secteur affiché d'une entrée : proposé compris pour sa titulaire, validé seulement pour un visiteur. */
export function shownSector(item: SectorFields, owner: boolean): string | null {
  if (!item.sector_topic_id) return null;
  return owner || item.sector_confirmed ? item.sector_topic_id : null;
}

/**
 * Les compétences groupées par secteur, les plus fournis d'abord, « sans secteur » à
 * la fin. Un seul groupe sans secteur veut dire : rien n'est rangé, l'écran garde l'affichage à plat.
 */
export function arrangeBySector<T extends SectorFields>(items: T[], owner: boolean): SectorGroup<T>[] {
  const groups = new Map<string | null, SectorGroup<T>>();
  for (const item of items) {
    const sectorId = shownSector(item, owner);
    const g = groups.get(sectorId) ?? { sectorId, proposed: false, items: [] };
    g.items.push(item);
    if (sectorId && !item.sector_confirmed) g.proposed = true;
    groups.set(sectorId, g);
  }
  return [...groups.values()].sort((a, b) =>
    a.sectorId === null ? 1 : b.sectorId === null ? -1 : b.items.length - a.items.length);
}

/** Toutes les lignes d'un groupe (la même compétence dans les deux langues compte pour plusieurs lignes). */
export function sectorGroupIds<T extends SectorFields>(group: SectorGroup<T>): string[] {
  return group.items.flatMap((i) => i.ids ?? [i.id]);
}

/**
 * Les secteurs phares d'un profil (PA, 2026-12-14) : les 2-3 secteurs validés les plus fournis, pour l'aperçu ; la
 * liste complète reste dans l'onglet « Compétences et services ». À égalité, l'ordre reçu (le plus sûr d'abord).
 */
export function topSectors<T extends SectorFields>(items: T[], count = 3): SectorGroup<T>[] {
  return arrangeBySector(items, false).filter((g) => g.sectorId !== null).slice(0, count);
}

/**
 * Les compétences à montrer sur une carte (Explorer › Personnes, PA 2026-12-14) : d'abord celles du secteur le plus
 * fourni, puis des suivants ; celles sans secteur validé en dernier.
 */
export function featuredSkills<T extends SectorFields>(items: T[], count = 3): T[] {
  return arrangeBySector(items, false).flatMap((g) => g.items).slice(0, count);
}
