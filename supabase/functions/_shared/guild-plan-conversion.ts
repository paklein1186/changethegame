// @ts-nocheck — partagé par guild-plan-conversion et ses tests (le client et Stripe sont passés en paramètres).
// Passe les adhésions en cours d'une guilde vers les packs qui remplacent leurs formules retirées.
// Relançable : une adhésion déjà convertie n'est plus concernée, une adhésion en échec est reprise.

export interface ConversionLine {
  user_id: string;
  from: string;
  to: string;
  until: string | null;
  renewal: "stopped" | "unchanged";
  result: "preview" | "converted" | "stripe_error" | "error";
}

const ACTIVE = ["active", "grace"];

/** Formules retirées → pack de remplacement (le pack doit exister). */
export function replacements(plans: any[]): Map<string, string> {
  const packs = new Set(plans.filter((p) => p.pack_type).map((p) => p.code));
  return new Map(
    plans
      .filter((p) => !p.active && !p.pack_type && packs.has(p.replaced_by_plan_code))
      .map((p) => [p.code, p.replaced_by_plan_code]),
  );
}

export async function convertGuildPlans(admin: any, stripe: any | null, guildId: string, apply: boolean) {
  const { data: plans, error: plansError } = await admin.from("guild_membership_plans").select("*").eq("guild_id", guildId);
  if (plansError) throw plansError;
  const map = replacements(plans ?? []);

  const { data: all, error } = await admin.from("user_guild_plans").select("*").eq("guild_id", guildId);
  if (error) throw error;
  const isOver = (r: any) => {
    const end = r.current_period_end ?? r.membership_expires_at;
    const grace = r.status === "grace" ? 7 * 86400_000 : 0;
    return end && new Date(end).getTime() + grace <= Date.now();
  };
  const rows = (all ?? []).filter((r: any) => map.has(r.plan_code) && ACTIVE.includes(r.status) && !isOver(r));
  // Paiement en retard : Stripe réessaie encore. À convertir une fois la situation réglée.
  const pastDue = (all ?? []).filter((r: any) => map.has(r.plan_code) && r.status === "past_due").length;

  // Un abonnement peut porter le payeur et ses bénéficiaires : on ne le règle chez Stripe qu'une fois, avant la base.
  const subs = new Map<string, "stopped" | "unchanged" | "error">();
  const settle = async (subId: string | null) => {
    if (!subId) return "unchanged";
    if (subs.has(subId)) return subs.get(subId);
    let state: "stopped" | "unchanged" | "error" = "error";
    try {
      if (!stripe) throw new Error("Stripe is not configured");
      const sub = await stripe.subscriptions.retrieve(subId);
      const to = sub.metadata?.guild_id === guildId ? map.get(sub.metadata?.plan_code) : undefined;
      // Métadonnées déjà converties (reprise après un échec) : l'abonnement est déjà arrêté.
      if (sub.metadata?.converted_from) state = "stopped";
      // Le payeur a déjà un pack (seul le bénéficiaire avait une ancienne formule) : son renouvellement ne change pas.
      else if (!to) state = "unchanged";
      else {
        if (apply && sub.status !== "canceled") {
          await stripe.subscriptions.update(subId, {
            cancel_at_period_end: true,
            // Sans cela, le prochain événement Stripe remettrait l'ancienne formule.
            metadata: { ...sub.metadata, plan_code: to, converted_from: sub.metadata.plan_code },
          });
        }
        state = "stopped";
      }
    } catch (e) {
      console.log(`[GUILD-PLAN-CONVERSION] Stripe ${subId} - ${e instanceof Error ? e.message : String(e)}`);
    }
    subs.set(subId, state);
    return state;
  };

  const lines: ConversionLine[] = [];
  for (const r of rows) {
    const state = await settle(r.stripe_subscription_id);
    const line: ConversionLine = {
      user_id: r.user_id,
      from: r.plan_code,
      to: map.get(r.plan_code)!,
      until: r.current_period_end ?? r.membership_expires_at ?? null,
      renewal: state === "stopped" ? "stopped" : "unchanged",
      result: state === "error" ? "stripe_error" : "preview",
    };
    if (apply && state !== "error") {
      const { data, error: rowError } = await admin.rpc("convert_guild_plan_row", { _row_id: r.id, _stop_renewal: state === "stopped" });
      line.result = rowError || !data ? "error" : "converted";
    }
    lines.push(line);
  }

  let codes = 0;
  if (apply) {
    const { data, error: codesError } = await admin.rpc("convert_guild_plan_codes", { _guild_id: guildId });
    if (codesError) throw codesError;
    codes = data ?? 0;
  }
  return { lines, codes, past_due: pastDue };
}
