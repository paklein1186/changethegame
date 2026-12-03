/** Langues de l'interface. Toute autre langue du navigateur retombe sur l'anglais (fallbackLng). */
export type UiLanguage = "fr" | "en";

export const uiLanguage = (lng: string | null | undefined): UiLanguage => (String(lng ?? "").toLowerCase().startsWith("fr") ? "fr" : "en");

/**
 * À la connexion : la langue choisie dans le profil s'applique à l'écran. Un profil sans langue (compte neuf) garde
 * la langue de l'écran, celle du navigateur ou choisie sur la page, et l'enregistre : un compte créé en français
 * reste en français.
 */
export function profileLanguageSync(profileLanguage: string | null | undefined, screenLanguage: string | null | undefined):
  { apply: UiLanguage } | { save: UiLanguage } | null {
  if (!profileLanguage) return { save: uiLanguage(screenLanguage) };
  const wanted = uiLanguage(profileLanguage);
  return wanted === uiLanguage(screenLanguage) ? null : { apply: wanted };
}
