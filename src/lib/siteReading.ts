/**
 * Lecture d'un site par la plateforme (scrape-entity, scrape-organization) : réservée aux personnes connectées,
 * 30 lectures par heure (PA, 2026-12-14). Les appels passent par callFunction pour que le refus (401, 429) se lise :
 * functions.invoke laissait `data` vide et l'écran affichait une erreur générique.
 */
import type { TFunction } from "i18next";
import { callFunction, type FunctionResult } from "@/lib/callFunction";

export type SiteReader = "scrape-entity" | "scrape-organization";

export function readSiteWith<T>(fn: SiteReader, body: Record<string, unknown>): Promise<FunctionResult<T>> {
  return callFunction<T>(fn, body);
}

/** Le message d'un refus connu (compte requis, quota atteint), sinon null. */
export function siteReadingErrorKey(error: { code: string | null } | null | undefined): string | null {
  if (error?.code === "sign_in_required") return "siteReading.signInRequired";
  if (error?.code === "rate_limited") return "siteReading.rateLimited";
  return null;
}

/** Le texte à montrer pour une lecture refusée ou échouée : le refus connu, sinon le message reçu, sinon `fallback`. */
export function siteReadingErrorText(t: TFunction, error: { code: string | null; message: string | null } | null | undefined, fallback: string): string {
  const key = siteReadingErrorKey(error);
  return key ? t(key) : error?.message || fallback;
}

/**
 * Ce qu'on peut dire d'une structure à partir de la seule adresse de son site, sans le lire : le nom tiré du domaine
 * (« https://www.ferme-des-possibles.fr/accueil » → « Ferme des possibles »). Sert à l'assistant d'accueil des
 * visiteurs, pour qui la plateforme ne lit plus de site.
 */
export function nameFromSiteAddress(raw: string): string | null {
  let host: string;
  try {
    host = new URL(/^https?:\/\//i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`).hostname.toLowerCase();
  } catch {
    return null;
  }
  const labels = host.replace(/^www\d?\./, "").split(".").filter(Boolean);
  if (labels.length < 2) return null;
  const main = labels.length > 2 && labels[labels.length - 2].length <= 3 ? labels[labels.length - 3] : labels[labels.length - 2];
  const words = main.split(/[-_]+/).filter(Boolean);
  if (!words.length) return null;
  const text = words.join(" ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
