/**
 * Mettre à jour une fiche qui existe déjà à partir du dossier (décision de PA du 2026-12-13) : quand la guilde ou
 * l'organisation porteuse est déjà sur changethegame et que la personne l'administre, la page propose les champs
 * du dossier qui diffèrent de la fiche. Un champ vide sur la fiche est coché d'office ; un champ déjà rempli ne
 * l'est pas, pour ne jamais écraser sans le vouloir ce que ses administrateurs ont écrit.
 */
import type { IntegrationDossier } from "./format";

export const PAGE_FIELDS = ["description", "logo_url", "website_url", "linkedin_url", "instagram_url", "twitter_url"] as const;
export type PageField = (typeof PAGE_FIELDS)[number];
export type PageValues = Partial<Record<PageField, string | null>>;

export interface FieldChange {
  field: PageField;
  current: string | null;
  proposed: string;
  /** Coché d'office : la fiche n'a rien dans ce champ. */
  fillsGap: boolean;
}

/** Ce que le dossier propose pour la fiche ; `brokenLogo` écarte un logo dont l'adresse ne mène à aucune image. */
export function proposedPage(org: IntegrationDossier["organisation"], brokenLogo = false): PageValues {
  return {
    description: org.presentation?.texte ?? null,
    logo_url: brokenLogo ? null : org.logo?.url ?? null,
    website_url: org.site ?? null,
    linkedin_url: org.reseaux?.linkedin ?? null,
    instagram_url: org.reseaux?.instagram ?? null,
    twitter_url: org.reseaux?.x ?? null,
  };
}

const sameValue = (field: PageField, a: string, b: string) => {
  if (field === "description") return a.replace(/\s+/g, " ").trim() === b.replace(/\s+/g, " ").trim();
  const url = (u: string) => u.trim().toLowerCase().replace(/^https?:\/\/(www\.)?/, "").replace(/\/+$/, "");
  return url(a) === url(b);
};

/** Les champs où le dossier apporte quelque chose de différent de la fiche. */
export function pageChanges(current: PageValues, proposed: PageValues): FieldChange[] {
  return PAGE_FIELDS.flatMap((field) => {
    const next = proposed[field]?.trim();
    if (!next) return [];
    const now = current[field]?.trim() || null;
    if (now && sameValue(field, now, next)) return [];
    return [{ field, current: now, proposed: next, fillsGap: !now }];
  });
}

/** Les champs cochés : le choix de la personne, sinon ceux qui comblent un vide. */
export function pickedFields(changes: FieldChange[], picked: Partial<Record<PageField, boolean>>): PageField[] {
  return changes.filter((c) => picked[c.field] ?? c.fillsGap).map((c) => c.field);
}

/** Ce qui sera écrit sur la fiche. */
export function pagePatch(changes: FieldChange[], picked: Partial<Record<PageField, boolean>>): PageValues {
  const fields = new Set(pickedFields(changes, picked));
  return Object.fromEntries(changes.filter((c) => fields.has(c.field)).map((c) => [c.field, c.proposed])) as PageValues;
}
