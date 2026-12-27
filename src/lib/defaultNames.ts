import i18n from "i18next";

/**
 * Noms par défaut écrits en base en anglais avant la traduction de l'interface (salon « General », rôle « Operations »,
 * pages de site « Home », « About »…). Le calque qui réécrivait la page les traduisait à l'affichage ; ils le sont
 * désormais ici, dans la langue de l'écran, sans toucher à ce qui est stocké. Un nom choisi par quelqu'un reste tel quel.
 */
const DEFAULT_NAME_KEYS: Record<string, string> = {
  General: "general",
  Operations: "operations",
  Home: "home",
  About: "about",
  "Get in touch": "getInTouch",
  "Contact us": "contactUs",
  "Our story": "ourStory",
  "Learn more": "learnMore",
  Free: "free",
};

export function defaultNameLabel(name: string | null | undefined): string {
  if (!name) return name ?? "";
  const key = DEFAULT_NAME_KEYS[name.trim()];
  return key ? i18n.t(`defaultNames.${key}`) : name;
}
