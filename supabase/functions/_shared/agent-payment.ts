// Paiement d'un usage d'agent (20270119280000) : le quota du plan d'abord, sinon pay_agent, appelée avec la session
// de la personne (jamais la clé serveur : la base lit l'appelant, fixe le prix, la monnaie et les parts).
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.57.2";

export type PaymentFailure = { status: number; error: string };

/** Client qui agit au nom de la personne dont l'en-tête Authorization vient de la requête. */
export function callerClient(authHeader: string): SupabaseClient {
  return createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_ANON_KEY") ?? "", {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });
}

/** Consomme une interaction du plan de la personne s'il en reste ; profiles se cherche par user_id. */
export async function usePlanQuota(admin: SupabaseClient, userId: string): Promise<boolean> {
  const { data: profile } = await admin
    .from("profiles")
    .select("agent_interactions_this_month, agent_interactions_reset_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (!profile) return false;

  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);
  let used = Number((profile as any).agent_interactions_this_month ?? 0);
  const resetAt = (profile as any).agent_interactions_reset_at;
  if (!resetAt || new Date(resetAt) < monthStart) used = 0;

  const { data: sub } = await admin
    .from("user_subscriptions")
    .select("subscription_plans(monthly_agent_interactions)")
    .eq("user_id", userId)
    .eq("status", "active")
    .limit(1)
    .maybeSingle();
  const quota = Number((sub as any)?.subscription_plans?.monthly_agent_interactions ?? 0);
  if (quota <= 0 || used >= quota) return false;

  await admin.from("profiles")
    .update({ agent_interactions_this_month: used + 1, agent_interactions_reset_at: monthStart.toISOString() })
    .eq("user_id", userId);
  return true;
}

/** Fait payer l'usage par la personne ; rend l'échec à renvoyer tel quel, ou null si c'est payé. */
export async function payAgentUse(
  caller: SupabaseClient,
  args: { agentId: string; unitAgentId?: string | null; deep?: boolean },
): Promise<PaymentFailure | null> {
  const { error } = await caller.rpc("pay_agent", {
    p_agent_id: args.agentId,
    p_kind: "usage",
    p_unit_agent_id: args.unitAgentId ?? null,
    p_deep: !!args.deep,
  });
  if (!error) return null;
  const msg = String(error.message ?? "");
  if (/Insufficient (credits|coins)/i.test(msg)) {
    const currency = /coins/i.test(msg) ? "coins" : "credits";
    const price = (error as any).hint ? ` This agent costs ${(error as any).hint} ${currency} per interaction.` : "";
    return { status: 402, error: `Insufficient ${currency}.${price}` };
  }
  if (/not hired/i.test(msg)) return { status: 403, error: "You haven't hired this agent" };
  console.error("pay_agent failed:", msg);
  return { status: 500, error: "Payment failed" };
}
