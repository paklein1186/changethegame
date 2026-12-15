/**
 * Le formulaire de contact n'envoyait rien et remerciait quand même (audit « À propos », 2026-12-14) : il prépare
 * désormais un e-mail dans la messagerie de la personne, qui l'envoie elle-même. Rien ne part sans elle, et sa
 * réponse arrive à l'adresse affichée sur la page.
 */
export const CONTACT_EMAIL = "hello@changethegame.xyz";

export const CONTACT_TYPES = ["support", "feedback", "partnership", "bug"] as const;
export type ContactType = (typeof CONTACT_TYPES)[number];

/** Lien `mailto:` vers l'adresse de contact, avec un sujet (type de demande) et le message, encodés. */
export function contactMailto(subject: string, message: string, to: string = CONTACT_EMAIL): string {
  const params = [`subject=${encodeURIComponent(subject.trim())}`];
  if (message.trim()) params.push(`body=${encodeURIComponent(message.trim())}`);
  return `mailto:${to}?${params.join("&")}`;
}

/** Évènement qui ouvre la bulle de signalement de bug depuis n'importe quelle page (`/bugs`). */
export const OPEN_BUG_REPORT_EVENT = "ctg:open-bug-report";
