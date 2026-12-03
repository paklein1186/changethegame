// @ts-nocheck — partagé par guild-euro-checkout, guild-euro-webhook et guild-euro-confirm.
// Le renouvellement automatique n'a lieu que si la personne l'a autorisé avant de payer.
// Stripe Checkout crée toujours un abonnement qui se renouvelle : sans autorisation, on l'arrête dès le paiement confirmé.

/** Seul un « oui » explicite autorise le renouvellement ; une demande qui n'en parle pas vaut non. */
export const renewalChoice = (value: unknown): "yes" | "no" => (value === true ? "yes" : "no");

/** Texte affiché par Stripe à côté du bouton de paiement. */
export const renewalNotice = (choice: "yes" | "no", interval: string) =>
  choice === "yes"
    ? `Vous avez autorisé le renouvellement automatique chaque ${interval === "month" ? "mois" : "année"}. Vous pouvez l'arrêter à tout moment.`
    : "Vous n'avez pas autorisé le renouvellement automatique : ce paiement est unique. Votre adhésion s'arrêtera à la fin de la période payée, sans autre prélèvement.";

/**
 * Arrête le renouvellement d'un abonnement payé sans autorisation, une seule fois : si la personne le réactive ensuite
 * dans Stripe, un événement rejoué ou un paiement suivant ne défait pas son choix. Les abonnements sans choix
 * enregistré (antérieurs) ne sont pas touchés. Une erreur remonte, pour que Stripe réessaie.
 */
export async function applyRenewalChoice(stripe: any, sub: any) {
  const meta = sub?.metadata ?? {};
  if (meta.kind !== "guild_membership" || meta.auto_renew !== "no" || meta.renewal_stopped === "yes" || sub.status === "canceled") return sub;
  return await stripe.subscriptions.update(sub.id, {
    cancel_at_period_end: true,
    metadata: { ...meta, renewal_stopped: "yes" },
  });
}
