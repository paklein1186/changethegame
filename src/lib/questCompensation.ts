import { supabase } from "@/integrations/supabase/client";

/**
 * Compensations d'une quête (module OCU) : la base les inscrit (record_quest_compensation, 20270119670000). L'écran
 * ne donne que qui reçoit combien ; la base vérifie que l'appelant administre la quête, que chaque montant ne dépasse
 * pas ce qui reste à compenser, répartit sur les contributions, met à jour leur suivi et écrit le journal, en une
 * transaction et une seule fois par demande.
 */
export type CompensationMode = "coins" | "fiat" | "mixed";

export interface CompensationEntry {
  user_id: string;
  amount: number;
}

export interface CompensationResult {
  recorded: number;
  people: number;
  total: number;
  already_done: boolean;
}

/** Les montants à envoyer : arrondis au centime, positifs, une ligne par personne. */
export function compensationEntries(preview: { user_id: string; distribution: number }[]): CompensationEntry[] {
  const byUser = new Map<string, number>();
  for (const p of preview) {
    const amount = Math.round(p.distribution * 100) / 100;
    if (amount > 0) byUser.set(p.user_id, Math.round(((byUser.get(p.user_id) ?? 0) + amount) * 100) / 100);
  }
  return [...byUser].map(([user_id, amount]) => ({ user_id, amount }));
}

/** La clé d'une demande : la même distribution (personnes, montants, mode, devise) garde le même identifiant. */
export function compensationRequestKey(entries: CompensationEntry[], mode: CompensationMode, currency: string): string {
  const sorted = [...entries].sort((a, b) => a.user_id.localeCompare(b.user_id));
  return JSON.stringify([mode, currency, sorted.map((e) => [e.user_id, e.amount])]);
}

export async function recordQuestCompensation(args: {
  questId: string;
  entries: CompensationEntry[];
  mode: CompensationMode;
  currency: string;
  note: string;
  requestId: string;
}): Promise<{ data: CompensationResult | null; error: string | null }> {
  const { data, error } = await (supabase as any).rpc("record_quest_compensation", {
    p_quest_id: args.questId,
    p_entries: args.entries,
    p_mode: args.mode,
    p_currency: args.currency,
    p_note: args.note.trim() || null,
    p_request_id: args.requestId,
  });
  if (error) return { data: null, error: error.message ?? String(error) };
  return { data: data as CompensationResult, error: null };
}
