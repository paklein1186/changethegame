/**
 * Besoins supposés à valider, toutes quêtes confondues (PA, 2026-12-14) : le message de l'assistant menait à une
 * seule quête et laissait de côté les centaines d'autres. Regroupés par quête, la plus fournie d'abord.
 */
export interface AssumedNeed {
  id: string; quest_id: string; label: string; category: string; kind: string; reason: string | null; priority: number | null;
}

export interface AssumedNeedGroup { questId: string; items: AssumedNeed[] }

export function groupAssumedNeeds(rows: AssumedNeed[] = []): AssumedNeedGroup[] {
  const by = new Map<string, AssumedNeed[]>();
  for (const r of rows) by.set(r.quest_id, [...(by.get(r.quest_id) ?? []), r]);
  return [...by.entries()]
    .map(([questId, items]) => ({ questId, items: [...items].sort((a, b) => (a.priority ?? 2) - (b.priority ?? 2)) }))
    .sort((a, b) => b.items.length - a.items.length);
}
