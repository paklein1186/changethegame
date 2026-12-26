import type { Posture } from "@/lib/posture";

/**
 * Les cinq portes de la home publique (`/home`), dans l'ordre de l'écran : les deux premières en grand.
 * Chaque porte retient la posture (`setPosture`) pour que l'inscription reparte du bon parcours
 * (`startForPosture`). Textes sous `metaHome.doors.<key>` ; « À propos › En bref » reprend la même liste.
 */
export const HOME_DOORS = [
  { key: "initiative", posture: "initiative", to: "/home/initiative", primary: true },
  { key: "territory", posture: "territory", to: "/home/territoire", primary: true },
  { key: "contributor", posture: "contributor", to: "/competences", primary: false },
  { key: "organization", posture: "organization", to: "/initiative?pour=organisation", primary: false },
  { key: "explorer", posture: "explorer", to: "/explore", primary: false },
] as const satisfies readonly { key: string; posture: Posture; to: string; primary: boolean }[];

export type HomeDoor = (typeof HOME_DOORS)[number];
export type HomeDoorKey = HomeDoor["key"];
