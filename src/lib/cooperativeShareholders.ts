/**
 * Combien de sociétaires détiennent des parts A, B et C (décision PA du 2026-12-15 : le nombre seulement, par classe,
 * sans aucun nom). La base compte (`cooperative_shareholder_counts()`, migration 20270119110000) : personnes ou
 * organisations distinctes, parts payées non remboursées. Lisible sans compte ; `shareholdings` reste fermée.
 */
import { supabase } from "@/integrations/supabase/client";
import type { ShareClass } from "@/lib/colleges";

export type ShareholderCounts = Record<ShareClass, number>;

const EMPTY: ShareholderCounts = { A: 0, B: 0, C: 0 };

/** Lignes `(share_class, holders)` → un nombre par classe ; toute autre colonne est ignorée, une classe absente vaut 0. */
export function parseShareholderCounts(data: unknown): ShareholderCounts {
  const counts: ShareholderCounts = { ...EMPTY };
  if (!Array.isArray(data)) return counts;
  for (const row of data) {
    if (!row || typeof row !== "object") continue;
    const { share_class, holders } = row as { share_class?: unknown; holders?: unknown };
    if (share_class !== "A" && share_class !== "B" && share_class !== "C") continue;
    const n = Number(holders);
    counts[share_class] = Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  }
  return counts;
}

export async function fetchShareholderCounts(): Promise<ShareholderCounts> {
  const { data, error } = await (supabase as unknown as {
    rpc: (name: string) => Promise<{ data: unknown; error: { message: string } | null }>;
  }).rpc("cooperative_shareholder_counts");
  if (error) throw new Error(error.message);
  return parseShareholderCounts(data);
}
