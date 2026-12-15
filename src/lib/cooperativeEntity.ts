/**
 * Qui émet les parts et quels documents font foi (lot 5 de l'audit « À propos », décisions PA du 2026-12-15) :
 * tant que la coopérative changethegame n'est pas constituée, l'émetteur affiché est Poiethic, la structure qui porte
 * la plateforme (déjà nommée dans LICENCES.md et sa page d'organisation). Les statuts et le règlement d'ordre
 * intérieur ne sont pas encore publiables : ils le seront à la constitution. Aucun numéro d'entreprise ni adresse
 * n'est affiché tant qu'ils ne sont pas confirmés.
 */
export const COOPERATIVE_ISSUER = {
  name: "Poiethic SRL",
  /** Sa page d'organisation sur la plateforme. */
  path: "/companies/e786a8cc-6e46-4fed-ae25-0e5fed5f7f90",
} as const;

/** Documents de la coopérative, publiés à sa constitution (clés `aboutCooperative.entity.documents.*`). */
export const COOPERATIVE_DOCUMENTS = ["statutes", "rules"] as const;
export type CooperativeDocument = (typeof COOPERATIVE_DOCUMENTS)[number];
