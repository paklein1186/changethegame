import type { TFunction } from "i18next";

/** Ce que « Valider et créer » va faire, compté sur la sélection du dossier. */
export type ReviewCounts = {
  guilds: number;
  companies: number;
  quests: number;
  needs: number;
  /** Fiches d'acteurs créées (acteurs absents de la plateforme). */
  actorPages: number;
  /** Projets du dossier déjà présents (quête ou guilde), rattachés au lieu d'être recréés. */
  linkedProjects: number;
  /** Acteurs déjà inscrits, reliés à la guilde ou aux quêtes. */
  linkedActors: number;
};

/**
 * Une phrase au futur, sans « (s) » et sans répétition : « En validant : création de 1 guilde, 3 quêtes et
 * 9 fiches d'acteurs ; 1 projet déjà présent rattaché ; 2 acteurs déjà inscrits reliés. » Les zéros sont omis.
 */
export function reviewSummary(t: TFunction, c: ReviewCounts): string {
  const created = (
    [
      ["guilds", c.guilds],
      ["companies", c.companies],
      ["quests", c.quests],
      ["needs", c.needs],
      ["actorPages", c.actorPages],
    ] as const
  )
    .filter(([, n]) => n > 0)
    .map(([key, n]) => t(`integrationReview.counts.${key}`, { count: n }));

  const clauses: string[] = [];
  if (created.length) {
    const list = created.length > 1
      ? `${created.slice(0, -1).join(", ")}${t("integrationReview.counts.and")}${created[created.length - 1]}`
      : created[0];
    clauses.push(t("integrationReview.counts.create", { list }));
  }
  if (c.linkedProjects > 0) clauses.push(t("integrationReview.counts.linkedProjects", { count: c.linkedProjects }));
  if (c.linkedActors > 0) clauses.push(t("integrationReview.counts.linkedActors", { count: c.linkedActors }));

  if (!clauses.length) return t("integrationReview.counts.nothing");
  return t("integrationReview.counts.sentence", { clauses: clauses.join(t("integrationReview.counts.separator")) });
}
