/**
 * Packs d'adhésion d'une guilde : combien de places, quel montant, combien de codes à distribuer.
 * Copié à l'identique dans supabase/functions/_shared/membership-packs.ts (un test le vérifie) : l'écran
 * affiche le total, le serveur le recalcule. Aucun montant ici : ils viennent des réglages de la guilde.
 */

export const PACK_TYPES = ["adherent", "lieu", "organisation", "reseau", "acteur_public", "acteur_prive"] as const;
export type PackType = (typeof PACK_TYPES)[number];

export const MAX_PLACES = 500;

export interface PackPricing {
  pack_type: PackType;
  base_amount_cents: number;
  per_extra_person_cents: number;
  /** Places comprises dans le montant de base. */
  included_places: number;
}

export interface PackQuote {
  places: number;
  amountCents: number;
  /** Places à transmettre : un code par place. */
  codes: number;
}

/** Packs pour plusieurs personnes ou lieux ; les autres (adhérent, lieu) valent pour une seule adhésion. */
export function packHasPlaces(type: PackType): boolean {
  return type !== "adherent" && type !== "lieu";
}

/** La première place revient à la personne qui paie, sauf pour un réseau : toutes ses places vont à ses lieux. */
export function payerTakesPlace(type: PackType): boolean {
  return type !== "reseau";
}

/** On prend au moins les places comprises dans le prix, et jamais moins d'une. */
export function minPlaces(plan: PackPricing): number {
  return packHasPlaces(plan.pack_type) ? Math.max(1, plan.included_places) : 1;
}

/** Montant et codes pour un nombre de places ; null si ce nombre n'est pas possible pour ce pack. */
export function packQuote(plan: PackPricing, places: number): PackQuote | null {
  if (!packHasPlaces(plan.pack_type)) {
    return places === 1 ? { places: 1, amountCents: plan.base_amount_cents, codes: 0 } : null;
  }
  if (!Number.isInteger(places) || places < minPlaces(plan) || places > MAX_PLACES) return null;
  return {
    places,
    amountCents: plan.base_amount_cents + plan.per_extra_person_cents * Math.max(0, places - plan.included_places),
    codes: payerTakesPlace(plan.pack_type) ? places - 1 : places,
  };
}
