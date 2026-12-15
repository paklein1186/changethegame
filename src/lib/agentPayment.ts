import { supabase } from "@/integrations/supabase/client";

/**
 * Engager un agent (20270119280000) : pay_agent lit la personne connectée, prend le prix et la monnaie sur la fiche de
 * l'agent, débite, verse les parts dans la même monnaie et inscrit l'engagement, d'un bloc. L'usage, lui, est payé
 * par agent-chat / unit-agent-chat sur le serveur : l'écran ne paie jamais un message.
 */
export async function hireAgent(agentId: string): Promise<void> {
  const { error } = await supabase.rpc("pay_agent" as any, { p_agent_id: agentId, p_kind: "hire" });
  if (error) throw new Error(/Insufficient/i.test(error.message) ? "insufficient" : error.message);
}
