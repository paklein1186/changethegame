/**
 * Contenu fixe de « À propos › En bref » et de « Comment ça marche » (audit À propos, lot 4, 2026-12-15).
 * Les textes sont sous `aboutBrief.*` et `howItWorksV2.*` ; ici, seulement l'ordre et les liens.
 */

/** Ce qu'on trouve aujourd'hui sur la plateforme, avec l'endroit où le voir. */
export const ABOUT_OFFERINGS = [
  { key: "guilds", to: "/explore?tab=guilds" },
  { key: "quests", to: "/explore?tab=needs" },
  { key: "services", to: "/competences" },
  { key: "methodologies", to: "/explore?tab=methodologies" },
  { key: "territories", to: "/territories" },
  { key: "assistant", to: "/integrer" },
] as const;

export type AboutOfferingKey = (typeof ABOUT_OFFERINGS)[number]["key"];

/** Les étapes de « Comment ça marche », sur les objets réels. */
export const HOW_IT_WORKS_STEPS = ["start", "guilds", "quests", "services", "methodologies", "contribute"] as const;

/**
 * Les monnaies, l'euro d'abord : c'est la seule qui se paie. Les autres restent internes et ne s'échangent
 * pas entre elles librement. L'XP ne donne aucun droit de vote (une voix par personne dans la coopérative).
 */
export const CURRENCIES = ["euro", "coins", "credits", "ctg", "xp"] as const;

export type CurrencyKey = (typeof CURRENCIES)[number];

/** Où lire le détail des monnaies (l'espace Économie). */
export const ECONOMY_PATH = "/ecosystem";

/** Les deux liens de « Qui la porte » : onglets du hub `/about`. */
export const ABOUT_CARRIER_LINKS = [
  { key: "cooperative", to: "/about?tab=cooperative" },
  { key: "team", to: "/about?tab=team" },
] as const;

/** La guilde Trois-Tiers, la preuve qu'on montre (même adresse que la home publique). */
export const TROIS_TIERS_PATH = "/guilds/4964c699-4684-43a9-b508-cee21c77e24e";
