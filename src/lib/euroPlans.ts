/**
 * Formules de cotisation en euros d'une guilde (réglage « Cotisation en euros »).
 * Une formule retirée n'est plus proposée mais reste en base : les abonnements en cours la citent encore
 * et `prepareOrder` la refuse seulement pour les nouvelles commandes. On ne supprime donc jamais une formule enregistrée.
 */

export interface EuroPlanAmounts {
  perSeat?: boolean;
  perPerson: string;
  perSmallPlace: string;
  perLargePlace: string;
}

const isZero = (value: string) => {
  const n = Number(String(value).replace(",", "."));
  return !value.trim() || (Number.isFinite(n) && n === 0);
};

/**
 * Montants par personne en plus et par lieu : hérités des anciennes formules. Affichés seulement sur une formule
 * hors siège qui en a déjà, pour qu'on puisse les relire ou les remettre à zéro ; une nouvelle formule a un seul montant.
 */
export const showsLegacyAmounts = (row: EuroPlanAmounts): boolean =>
  !row.perSeat && ![row.perPerson, row.perSmallPlace, row.perLargePlace].every(isZero);

/** Index des formules proposées (et des nouvelles) d'un côté, des formules retirées de l'autre. */
export function splitPlans<T extends { active: boolean; isNew?: boolean }>(rows: T[]): { offered: number[]; retired: number[] } {
  const offered: number[] = [];
  const retired: number[] = [];
  rows.forEach((row, i) => (row.active || row.isNew ? offered : retired).push(i));
  return { offered, retired };
}

/** Badge donné aux personnes qui prennent une formule créée ici (catalogue troistiers.space, voir AGENTS.md). */
export const NEW_PLAN_BADGES = ["adherent"];

/** Formule unique décrite dans le Handbook : même cotisation pour tous, une structure paie des sièges pour ses membres. */
export const ADHESION_MODEL = {
  code: "adhesion",
  label: "Adhésion",
  billing_interval: "year" as const,
  base: "100",
  perPerson: "0",
  perSmallPlace: "0",
  perLargePlace: "0",
  active: true,
  perSeat: true,
  transfer: true,
  description:
    "La cotisation est la même pour tous : citoyen, représentant d'un lieu ou salarié d'une organisation. Une structure peut payer des sièges pour ses membres.",
  benefits: [
    "L'espace membre",
    "La bibliothèque",
    "Les rencontres",
    "Les projets",
    "Les services se commandent à part",
  ].join("\n"),
};
