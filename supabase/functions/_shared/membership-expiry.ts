// Rappels avant la fin d'une adhésion qui ne se renouvelle pas toute seule : un mois, une semaine et un jour avant.
// Choix des personnes à prévenir, sans base ni e-mail : testé dans src/lib/__tests__/membershipExpiry.test.ts.

export type Stage = 30 | 7 | 1;
export interface PlanRow {
  id: string; user_id: string; guild_id: string; plan_code: string; status: string; current_period_end: string | null;
  cancel_at_period_end: boolean | null; stripe_subscription_id: string | null; stripe_customer_id: string | null; chosen_fee_credits: number | null;
}
export interface OrderRow {
  id: string; guild_id: string; plan_code: string; status: string; current_period_end: string | null; cancel_at_period_end: boolean | null;
  stripe_subscription_id: string | null; payer_entity_id: string | null; seats_members: number; seats_tiers: number;
  /** Référent de l'entité, sinon la personne qui a commandé. */
  recipient: string | null;
}
export interface Expiry {
  kind: "own" | "seat" | "order"; subjectId: string; userId: string; guildId: string; planCode: string; end: string; days: Stage; seats?: number;
}

/** Jour du calendrier à Bruxelles, compté en jours : « demain » ne dépend pas de l'heure du rappel. */
const dayNumber = (d: Date) => Date.parse(`${d.toLocaleDateString("en-CA", { timeZone: "Europe/Brussels" })}T00:00:00Z`) / 86_400_000;

/** Palier à envoyer aujourd'hui, ou null. Une formule au mois n'a pas de rappel un mois avant : il partirait au paiement. */
export function expiryStage(end: string, now: Date, interval: string): Stage | null {
  if (Date.parse(end) <= now.getTime()) return null;
  const left = dayNumber(new Date(end)) - dayNumber(now);
  if (left <= 1) return 1;
  if (left <= 7) return 7;
  return left <= 30 && interval !== "month" ? 30 : null;
}

/** Seul un abonnement Stripe non arrêté se renouvelle ; un virement (« virement_… ») ou une adhésion reprise à la main, jamais. */
const renews = (r: { stripe_subscription_id: string | null; cancel_at_period_end: boolean | null }) =>
  !!r.stripe_subscription_id?.startsWith("sub_") && !r.cancel_at_period_end;

/** Commande suivie à part : celle d'une entité, ou des sièges offerts sans siège pour soi. Sinon, l'adhésion de la personne suffit. */
export const ownOrder = (o: { payer_entity_id: string | null; seats_members: number }) => !!o.payer_entity_id || !o.seats_members;

/**
 * @param plans toutes les adhésions des guildes concernées qui se terminent bientôt, et celles des mêmes personnes
 * @param orders toutes les commandes liées à ces adhésions ou qui se terminent bientôt
 * @param payers abonnements payés par une personne, pour savoir si la place de quelqu'un d'autre se renouvelle
 * @param sent rappels déjà partis, sous la forme « id|fin|palier »
 */
export function dueExpiries(
  { plans, orders, payers, sent, intervals, now }:
    { plans: PlanRow[]; orders: OrderRow[]; payers: PlanRow[]; sent: Set<string>; intervals: Map<string, string>; now: Date },
): Expiry[] {
  const out: Expiry[] = [];
  const stageFor = (id: string, guildId: string, planCode: string, end: string) => {
    const days = expiryStage(end, now, intervals.get(`${guildId}|${planCode}`) ?? "year");
    return days && !sent.has(sentKey(id, end, days)) ? days : null;
  };

  for (const o of orders) {
    if (o.status !== "active" || !o.current_period_end || !o.recipient || !ownOrder(o) || renews(o)) continue;
    const days = stageFor(o.id, o.guild_id, o.plan_code, o.current_period_end);
    if (days) out.push({ kind: "order", subjectId: o.id, userId: o.recipient, guildId: o.guild_id, planCode: o.plan_code, end: o.current_period_end, days, seats: o.seats_members + o.seats_tiers });
  }

  // Le siège de la personne qui gère la commande : un seul message, celui de la commande.
  const told = new Set(orders.filter((o) => o.status === "active" && ownOrder(o) && !renews(o)).map((o) => `${o.recipient}|${o.stripe_subscription_id}`));
  const source = new Map<string, { stripe_subscription_id: string | null; cancel_at_period_end: boolean | null }>();
  for (const p of payers) if (p.stripe_subscription_id && p.stripe_customer_id) source.set(p.stripe_subscription_id, p);
  for (const o of orders) if (o.stripe_subscription_id) source.set(o.stripe_subscription_id, o);

  for (const p of plans) {
    // Les cotisations en Coins ont leur propre renouvellement.
    if (p.status !== "active" || !p.current_period_end || p.chosen_fee_credits) continue;
    const paid = p.stripe_customer_id ? p : (p.stripe_subscription_id && source.get(p.stripe_subscription_id)) || p;
    if (renews(paid) || told.has(`${p.user_id}|${p.stripe_subscription_id}`)) continue;
    // Une autre adhésion à la même guilde prend la suite : rien ne s'arrête pour la personne.
    const continues = plans.some((x) => x.id !== p.id && x.user_id === p.user_id && x.guild_id === p.guild_id && x.status === "active" &&
      (!x.current_period_end || Date.parse(x.current_period_end) > Date.parse(p.current_period_end!) ||
        (Date.parse(x.current_period_end) > now.getTime() && renews(x))));
    if (continues) continue;
    const days = stageFor(p.id, p.guild_id, p.plan_code, p.current_period_end);
    const seat = !p.stripe_customer_id && !!p.stripe_subscription_id && !isOwnTransfer(p, orders);
    if (days) out.push({ kind: seat ? "seat" : "own", subjectId: p.id, userId: p.user_id, guildId: p.guild_id, planCode: p.plan_code, end: p.current_period_end, days });
  }
  return out;
}

/** Adhésion payée pour soi par virement : pas de client Stripe, mais ce n'est pas un siège offert. */
const isOwnTransfer = (p: PlanRow, orders: OrderRow[]) =>
  orders.some((o) => o.stripe_subscription_id === p.stripe_subscription_id && !o.payer_entity_id && o.recipient === p.user_id);

export const sentKey = (id: string, end: string, days: number) => `${id}|${new Date(end).toISOString()}|${days}`;
