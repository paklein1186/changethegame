/**
 * Ce que les pages disent des trois classes de parts (lot 2 de l'audit « À propos », décisions PA du 2026-12-15) :
 * prix, voix et sièges viennent seulement de `SHARE_CLASSES` (les mêmes règles que la base), jamais d'un texte.
 * Les textes (`shareClasses.*` dans src/i18n) ne contiennent aucun montant : ils reçoivent le prix formaté ici.
 * Affichage seulement : le prix encaissé est décidé par `create-checkout`, côté serveur.
 */
import type { TFunction } from "i18next";
import { SHARE_CLASSES, type ShareClass } from "@/lib/colleges";
import { contactMailto } from "@/lib/contactMail";

/** Ordre d'affichage des classes, de la plus engageante à la plus ouverte, comme les pages l'ont toujours montré. */
export const SHARE_CLASS_ORDER: readonly ShareClass[] = ["A", "B", "C"];

/** Candidatures A et C : l'adresse de contact unique (hello@, décision de l'audit « À propos »). */
export const SHARE_CLASS_MAILTO: Record<"A" | "C", string> = {
  A: "mailto:hello@changethegame.xyz?subject=Class%20A%20Membership%20Application",
  C: "mailto:hello@changethegame.xyz?subject=Class%20C%20Strategic%20Participation",
};

/** Montant en euros, sans centimes, dans la langue de l'écran (« 25 000 € », « €25,000 »). */
export function formatEuros(amount: number, lang: string): string {
  const locale = lang.toLowerCase().startsWith("fr") ? "fr-FR" : "en-GB";
  return new Intl.NumberFormat(locale, { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(amount);
}

/** Prix affiché d'un nombre de parts d'une classe (le serveur recalcule le sien). */
export function sharesTotal(shareClass: ShareClass, quantity: number): number {
  return SHARE_CLASSES[shareClass].price * quantity;
}

export type ShareClassFacts = {
  shareClass: ShareClass;
  title: string;
  /** Qui peut souscrire, et qui agrée. */
  who: string;
  price: string;
  votes: string;
  seats: string;
};

/** Les faits chiffrés d'une classe, traduits : prix, voix et sièges lus dans SHARE_CLASSES. */
export function shareClassFacts(shareClass: ShareClass, t: TFunction, lang: string): ShareClassFacts {
  const { price, votes, seats } = SHARE_CLASSES[shareClass];
  return {
    shareClass,
    title: t(`shareClasses.${shareClass}.title`),
    who: t(`shareClasses.${shareClass}.who`),
    price: t("shareClasses.pricePerShare", { price: formatEuros(price, lang) }),
    votes: t("shareClasses.votesValue", { count: votes }),
    seats: seats > 0 ? t("shareClasses.seatsValue", { count: seats }) : t("shareClasses.noSeat"),
  };
}

/** Voix par classe, pour les phrases qui les citent toutes (« B : 1, C : 2, A : 3 »). */
export function votesByClass(): { a: number; b: number; c: number } {
  return { a: SHARE_CLASSES.A.votes, b: SHARE_CLASSES.B.votes, c: SHARE_CLASSES.C.votes };
}

/**
 * Achat de parts ouvert ou non (lot 5 de l'audit « À propos », décision PA du 2026-12-15) : tant que la coopérative
 * est en constitution et que la vérification juridique n'est pas faite, aucune part ne se vend. Les pages proposent
 * « Manifester mon intérêt » (un e-mail préparé, rien n'est écrit en base) à la place du paiement. Passer ce drapeau
 * à `true` suffit à rouvrir l'achat : le parcours `create-checkout` / `stripe-webhook` n'a pas été touché.
 */
export const SHARE_PURCHASE_OPEN = false;

/** Ce que la personne a choisi avant de manifester son intérêt : la classe, et pour B le nombre de parts. */
export type ShareInterestChoice = { shareClass?: ShareClass; quantity?: number };

/**
 * E-mail « Manifester mon intérêt » vers l'adresse de contact, préparé dans la messagerie de la personne qui
 * l'envoie elle-même (`contactMailto`) : sujet et texte portent la classe et le nombre choisis, s'il y en a.
 */
export function shareInterestMailto(t: TFunction, choice: ShareInterestChoice = {}): string {
  const { shareClass, quantity } = choice;
  const subject = shareClass ? t("shareInterest.subjectClass", { shareClass }) : t("shareInterest.subject");
  const lines = [t("shareInterest.bodyIntro")];
  if (shareClass) lines.push(t("shareInterest.bodyClass", { title: t(`shareClasses.${shareClass}.title`) }));
  if (shareClass && quantity && quantity > 0) lines.push(t("shareInterest.bodyQuantity", { count: quantity }));
  lines.push("", t("shareInterest.bodyOutro"));
  return contactMailto(subject, lines.join("\n"));
}
